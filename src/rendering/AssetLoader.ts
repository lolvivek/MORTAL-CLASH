import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();
const resolved = new Map<string, GLTF>();

export const MODEL_PATHS = {
  weapons: {
    katana: 'assets/models/weapons/Katana.glb',
    greatsword: 'assets/models/weapons/Greatsword.glb',
    dual: 'assets/models/weapons/DualBlade.glb',
    spear: 'assets/models/weapons/Spear.glb',
  },
  arena: {
    shrine: 'assets/models/arena/Shrine.glb',
    brazier: 'assets/models/arena/Brazier.glb',
    templeColumn: 'assets/models/arena/TempleColumn.glb',
    templeAltar: 'assets/models/arena/TempleAltar.glb',
    templeBanner: 'assets/models/arena/TempleBanner.glb',
    ruinWall: 'assets/models/arena/RuinWall.glb',
    brokenColumn: 'assets/models/arena/BrokenColumn.glb',
    boulder: 'assets/models/arena/Boulder.glb',
    darkTree: 'assets/models/arena/DarkTree.glb',
    trainingDummyPost: 'assets/models/arena/TrainingDummyPost.glb',
  },
  props: {
    lockReticle: 'assets/models/props/LockReticle.glb',
    shrineBeacon: 'assets/models/props/ShrineBeacon.glb',
    domainGate: 'assets/models/props/DomainGate.glb',
    stasisCage: 'assets/models/props/StasisCage.glb',
    menuPedestal: 'assets/models/props/MenuPedestal.glb',
  },
} as const;

function resolveUrl(relPath: string): string {
  return new URL(relPath, document.baseURI).href;
}

export function loadGLTF(relPath: string): Promise<GLTF> {
  const url = resolveUrl(relPath);
  let pending = cache.get(url);
  if (pending) return pending;

  pending = new Promise<GLTF>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        resolved.set(url, gltf);
        resolve(gltf);
      },
      undefined,
      (err) => reject(err),
    );
  });
  cache.set(url, pending);
  return pending;
}

export function cloneCachedGLB(
  relPath: string,
  options: { castShadow?: boolean; receiveShadow?: boolean } = {},
): THREE.Group | null {
  const url = resolveUrl(relPath);
  const gltf = resolved.get(url);
  if (!gltf) return null;

  const clone = gltf.scene.clone(true);
  const cast = options.castShadow ?? true;
  const receive = options.receiveShadow ?? false;
  clone.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
  return clone;
}

export async function cloneGLBAsync(
  relPath: string,
  options: { castShadow?: boolean; receiveShadow?: boolean } = {},
): Promise<THREE.Group> {
  const gltf = await loadGLTF(relPath);
  const clone = gltf.scene.clone(true);
  const cast = options.castShadow ?? true;
  const receive = options.receiveShadow ?? false;
  clone.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
  return clone;
}

/** Preload all game weapon, arena, and prop GLBs so frame 1 has zero pop-in. */
export async function preloadAllGameModels(): Promise<void> {
  const allPaths = [
    ...Object.values(MODEL_PATHS.weapons),
    ...Object.values(MODEL_PATHS.arena),
    ...Object.values(MODEL_PATHS.props),
  ];
  await Promise.all(allPaths.map((p) => loadGLTF(p)));
}
