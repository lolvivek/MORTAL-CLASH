import * as THREE from 'three';
import { MODEL_PATHS, loadGLTF } from './AssetLoader';
import { HOODIE_URL } from '../characters/HoodieModel';
import { ASURA_MODEL, VHALZOR_MODEL, type PlayerCharacterId } from '../characters/identity';
import type { WeaponId } from '../weapons/Weapons';

const previewUrls = new Map<string, string>();

function frameObject(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  obj: THREE.Object3D,
  options: { yaw: number; pitch: number; focusUpper?: boolean; pad?: number },
): void {
  obj.rotation.set(0, options.yaw, 0);
  if (options.pitch !== 0) obj.rotation.x = options.pitch;
  scene.add(obj);
  obj.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (options.focusUpper) {
    // Bust framing for character portraits (head + chest + pauldrons).
    center.y = box.min.y + size.y * 0.68;
    size.y *= 0.48;
  }

  const maxDim = Math.max(size.x, size.y, size.z, 0.25);
  const fovRad = (camera.fov * Math.PI) / 180;
  const dist = (maxDim / (2 * Math.tan(fovRad / 2))) * (options.pad ?? 1.35);

  camera.position.set(center.x, center.y + maxDim * 0.08, center.z + dist);
  camera.lookAt(center);
}

/**
 * Render crisp 3D thumbnails from the actual GLB models using a temporary
 * offscreen WebGLRenderer so the HUD displays real 3D objects instead of CSS
 * text glyphs, with zero per-frame WebGL context overhead during gameplay.
 */
export async function generateModelPreviews(): Promise<void> {
  if (previewUrls.size > 0) return;

  const size = 160;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 50);

  const hemi = new THREE.HemisphereLight(0xb8c8ff, 0x2c2030, 1.3);
  const key = new THREE.DirectionalLight(0xffe0b5, 2.4);
  key.position.set(2.5, 3.5, 3.5);
  const rim = new THREE.DirectionalLight(0x6fb8ff, 1.4);
  rim.position.set(-2.5, 2.0, -2.5);
  scene.add(hemi, key, rim);

  const renderItem = async (
    keyName: string,
    relPath: string,
    opts: { yaw: number; pitch: number; focusUpper?: boolean; pad?: number; tiltZ?: number },
  ): Promise<void> => {
    try {
      const gltf = await loadGLTF(relPath);
      const model = gltf.scene.clone(true);
      if (opts.tiltZ) model.rotation.z = opts.tiltZ;
      const wrapper = new THREE.Group();
      wrapper.add(model);
      frameObject(scene, camera, wrapper, opts);
      renderer.render(scene, camera);
      previewUrls.set(keyName, renderer.domElement.toDataURL('image/png'));
      scene.remove(wrapper);
    } catch (err) {
      console.warn(`Failed to render 3D preview for ${keyName}`, err);
    }
  };

  await renderItem('char:vhalzor', VHALZOR_MODEL, { yaw: 0.35, pitch: 0.05, focusUpper: true, pad: 1.45 });
  await renderItem('char:hoodie', HOODIE_URL, { yaw: 0.35, pitch: 0.05, focusUpper: true, pad: 1.45 });
  await renderItem('char:asura', ASURA_MODEL, { yaw: 0.35, pitch: 0.05, focusUpper: true, pad: 1.1 });

  await renderItem('weapon:katana', MODEL_PATHS.weapons.katana, { yaw: 0.5, pitch: 0.15, tiltZ: -0.62, pad: 1.2 });
  await renderItem('weapon:greatsword', MODEL_PATHS.weapons.greatsword, { yaw: 0.45, pitch: 0.12, tiltZ: -0.62, pad: 1.18 });
  await renderItem('weapon:dual', MODEL_PATHS.weapons.dual, { yaw: 0.55, pitch: 0.15, tiltZ: -0.58, pad: 1.25 });
  await renderItem('weapon:spear', MODEL_PATHS.weapons.spear, { yaw: 0.4, pitch: 0.12, tiltZ: -0.68, pad: 1.1 });

  renderer.dispose();
  const gl = renderer.getContext();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
}

export function getCharacterPreviewUrl(id: PlayerCharacterId): string | undefined {
  return previewUrls.get(`char:${id}`);
}

export function getWeaponPreviewUrl(id: WeaponId): string | undefined {
  return previewUrls.get(`weapon:${id}`);
}
