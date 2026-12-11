import * as THREE from 'three';
import { settings } from '../core/Settings';

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky: THREE.Mesh;
  private stars: THREE.Points;
  private dynamicScale = 1;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 600);
    this.camera.position.set(0, 6, 18);

    this.scene.fog = new THREE.FogExp2(0x241b38, 0.012);

    this.hemi = new THREE.HemisphereLight(0x9fb0ff, 0x2a1f18, 0.85);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffc590, 2.6);
    this.sun.position.set(26, 38, 18);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -42;
    this.sun.shadow.camera.right = 42;
    this.sun.shadow.camera.top = 42;
    this.sun.shadow.camera.bottom = -42;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 120;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const fill = new THREE.DirectionalLight(0x6f8bff, 0.55);
    fill.position.set(-24, 18, -22);
    this.scene.add(fill);

    // Sky dome with a hand-written gradient shader.
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color(0x08081c) },
          mid: { value: new THREE.Color(0x3a2350) },
          horizon: { value: new THREE.Color(0xb06a44) },
          sunDir: { value: new THREE.Vector3(0.45, 0.32, 0.83).normalize() },
        },
        vertexShader: `
          varying vec3 vWorld;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = normalize(wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 top;
          uniform vec3 mid;
          uniform vec3 horizon;
          uniform vec3 sunDir;
          varying vec3 vWorld;
          void main() {
            float h = clamp(vWorld.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 col = mix(horizon, mid, smoothstep(0.46, 0.68, h));
            col = mix(col, top, smoothstep(0.62, 1.0, h));
            float sun = pow(max(dot(normalize(vWorld), sunDir), 0.0), 220.0);
            float glow = pow(max(dot(normalize(vWorld), sunDir), 0.0), 8.0) * 0.28;
            col += vec3(1.0, 0.72, 0.42) * (sun * 1.6 + glow);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    this.scene.add(this.sky);

    // Stars.
    const starPositions = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const a = Math.random() * Math.PI * 2;
      const y = 0.15 + Math.random() * 0.85;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      starPositions[i * 3] = Math.cos(a) * r * 380;
      starPositions[i * 3 + 1] = y * 380;
      starPositions[i * 3 + 2] = Math.sin(a) * r * 380;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xcdd8ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85 }),
    );
    this.scene.add(this.stars);

    this.applySettings();
    window.addEventListener('resize', () => this.resize());
  }

  applySettings(): void {
    const preset = settings.preset;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.sun.castShadow = preset.shadows;
    if (this.sun.shadow.mapSize.width !== preset.shadowMapSize) {
      this.sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.renderer.shadowMap.type = preset.shadowsSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = preset.fogDensity;
    this.applyPixelRatio();
  }

  private applyPixelRatio(): void {
    const preset = settings.preset;
    const base = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    const scale = (settings.value.resolutionScale / 100) * this.dynamicScale;
    this.renderer.setPixelRatio(Math.max(0.5, base * scale));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  /** Adaptive quality: drop internal resolution when frames run long. */
  setDynamicScale(scale: number): void {
    const clamped = Math.max(0.62, Math.min(1, scale));
    if (Math.abs(clamped - this.dynamicScale) < 0.01) return;
    this.dynamicScale = clamped;
    this.applyPixelRatio();
  }

  get scale(): number {
    return this.dynamicScale;
  }

  resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.applyPixelRatio();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  updateEnvironment(time: number): void {
    this.stars.rotation.y = time * 0.004;
    this.sky.position.copy(this.camera.position);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
