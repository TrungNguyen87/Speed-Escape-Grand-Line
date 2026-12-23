import * as THREE from 'three';
import { BRIDGE_WIDTH } from './sagas';
import type { CrewmateDef, DevilFruitType, SagaConfig } from './types';

export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  gearAura: THREE.Group;
  shieldDome: THREE.Mesh;
  hatGroup: THREE.Group;
  setGearVisual(tier: number, fruit: DevilFruitType | null): void;
}

/** Composite 12+ part Captain Rookie avatar pivoted at bottom-center (y = 0 at boot soles) */
export function buildPlayerRig(): PlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7cfa4, roughness: 0.65, metalness: 0.0 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.72, metalness: 0.05 });
  const shortMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.78, metalness: 0.05 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.62, metalness: 0.1 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.88 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.55, metalness: 0.12 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85, metalness: 0.05 });
  const strawMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.82, metalness: 0.02 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7, metalness: 0.05 });

  // Torso (primary silhouette)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.72, 12), vestMat);
  torso.position.y = 1.02;
  torso.castShadow = true;
  body.add(torso);

  // Chest buttons & sash accent
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.35, 0.14, 12), sashMat);
  sash.position.y = 0.72;
  body.add(sash);

  const btnGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.04, 8);
  btnGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 2; i++) {
    const btn = new THREE.Mesh(btnGeo, goldMat);
    btn.position.set(0, 0.94 + i * 0.2, -0.36);
    body.add(btn);
  }

  // Shorts pelvis
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.36, 0.28, 12), shortMat);
  pelvis.position.y = 0.56;
  pelvis.castShadow = true;
  body.add(pelvis);

  // Legs
  const makeLeg = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.18, 0.52, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.24, 8), shortMat);
    thigh.position.y = -0.1;
    thigh.castShadow = true;
    g.add(thigh);
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.24, 8), skinMat);
    calf.position.y = -0.32;
    g.add(calf);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.32), bootMat);
    boot.position.set(0, -0.45, -0.05);
    boot.castShadow = true;
    g.add(boot);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  // Arms
  const makeArm = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.45, 1.24, 0);
    const sleeve = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), vestMat);
    g.add(sleeve);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.46, 8), skinMat);
    upper.position.y = -0.24;
    upper.castShadow = true;
    g.add(upper);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 8), skinMat);
    fist.position.y = -0.5;
    g.add(fist);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  // Head + Hair + Straw Hat
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), skinMat);
  head.position.y = 1.66;
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.set(0, 1.69, 0.03);
  hair.rotation.x = 0.2;
  body.add(hair);

  // Eyes (facing -Z downrange)
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(s * 0.12, 1.64, -0.3);
    body.add(eye);
  }

  // Iconic Straw Hat (beveled brim + curved dome + crimson band)
  const hatGroup = new THREE.Group();
  hatGroup.position.y = 1.88;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.055, 22), strawMat);
  brim.castShadow = true;
  hatGroup.add(brim);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), strawMat);
  dome.position.y = 0.01;
  dome.castShadow = true;
  hatGroup.add(dome);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.385, 0.09, 18), bandMat);
  band.position.y = 0.075;
  hatGroup.add(band);
  body.add(hatGroup);

  // Flowing red scarf / cape accent trailing behind (+Z)
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.52), bandMat);
  scarf.position.set(0, 1.32, 0.34);
  scarf.rotation.x = -0.38;
  body.add(scarf);

  // Gear / Sun God Cloud Scarf + Aura Rings
  const gearAura = new THREE.Group();
  const auraRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.08, 10, 24),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.75 })
  );
  auraRing.rotation.x = Math.PI * 0.5;
  auraRing.position.y = 0.9;
  gearAura.add(auraRing);
  const cloudHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.16, 10, 20),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 0.55, roughness: 0.9 })
  );
  cloudHalo.position.set(0, 1.5, 0.25);
  cloudHalo.rotation.x = 0.45;
  gearAura.add(cloudHalo);
  gearAura.visible = false;
  body.add(gearAura);

  // Armament Haki / Rumble Guard Shield Dome
  const shieldDome = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 18, 14),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      roughness: 0.15,
      metalness: 0.6,
    })
  );
  shieldDome.position.y = 1.05;
  shieldDome.visible = false;
  root.add(shieldDome);

  const setGearVisual = (tier: number, fruit: DevilFruitType | null) => {
    if (tier >= 5) {
      hairMat.color.setHex(0xffffff);
      vestMat.color.setHex(0xf8fafc);
      shortMat.color.setHex(0xf1f5f9);
      skinMat.color.setHex(0xfff1e6);
      gearAura.visible = true;
      (auraRing.material as THREE.MeshBasicMaterial).color.setHex(0xfef08a);
      cloudHalo.visible = true;
    } else if (tier === 4) {
      hairMat.color.setHex(0x111827);
      vestMat.color.setHex(0x581c87);
      shortMat.color.setHex(0x1e1b4b);
      skinMat.color.setHex(0xf0abfc);
      gearAura.visible = true;
      (auraRing.material as THREE.MeshBasicMaterial).color.setHex(0xc084fc);
      cloudHalo.visible = false;
    } else if (tier === 2 || tier === 3) {
      hairMat.color.setHex(0x111827);
      vestMat.color.setHex(0xdc2626);
      shortMat.color.setHex(0x1d4ed8);
      skinMat.color.setHex(0xf9a8d4);
      gearAura.visible = true;
      (auraRing.material as THREE.MeshBasicMaterial).color.setHex(0xf8fafc);
      cloudHalo.visible = false;
    } else {
      hairMat.color.setHex(0x111827);
      vestMat.color.setHex(0xdc2626);
      shortMat.color.setHex(0x1d4ed8);
      skinMat.color.setHex(0xf7cfa4);
      gearAura.visible = Boolean(fruit);
      cloudHalo.visible = false;
    }

    if (fruit) {
      gearAura.visible = true;
      const fCol = fruit === 'FLAME' ? 0xf97316 : fruit === 'ICE' ? 0x38bdf8 : fruit === 'LIGHT' ? 0xfef08a : 0xf43f5e;
      (auraRing.material as THREE.MeshBasicMaterial).color.setHex(fCol);
    }
  };

  return { root, body, leftLeg, rightLeg, leftArm, rightArm, gearAura, shieldDome, hatGroup, setGearVisual };
}

/** Composite chibi crewmate companion */
export function buildCrewmateMesh(def: CrewmateDef): THREE.Group {
  const g = new THREE.Group();
  const mainMat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.55, metalness: 0.15 });
  const accMat = new THREE.MeshStandardMaterial({ color: def.accent, roughness: 0.35, metalness: 0.45 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7cfa4, roughness: 0.65 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.38, 10), mainMat);
  body.position.y = 0.25;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skinMat);
  head.position.y = 0.58;
  g.add(head);

  // Distinct headgear/accent per passive archetype
  if (def.passiveKey === 'shield') {
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 10), mainMat);
    hat.position.y = 0.78;
    g.add(hat);
    const antlerGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.24, 6);
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(antlerGeo, accMat);
      a.position.set(s * 0.26, 0.84, 0);
      a.rotation.z = s * -0.55;
      g.add(a);
    }
  } else if (def.passiveKey === 'slicer') {
    const katana = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.78), accMat);
    katana.position.set(0.24, 0.4, 0.05);
    katana.rotation.x = 0.5;
    g.add(katana);
  } else if (def.passiveKey === 'liberation' || def.passiveKey === 'burn') {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.06, 8, 16),
      new THREE.MeshBasicMaterial({ color: def.accent })
    );
    halo.position.y = 0.58;
    halo.rotation.x = Math.PI * 0.35;
    g.add(halo);
  } else {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), accMat);
    cap.position.y = 0.61;
    g.add(cap);
  }

  return g;
}

/** Composite Pirate Escape Ship at the Finish Pier (evolves across Tiers 1..4) */
export function buildPirateShip(tier: 1 | 2 | 3 | 4): THREE.Group {
  const ship = new THREE.Group();

  const hullColor = tier === 4 ? 0xb45309 : tier === 3 ? 0x92400e : tier === 2 ? 0x7c2d12 : 0x78350f;
  const trimColor = tier >= 3 ? 0xfbbf24 : 0xd6d3d1;
  const sailColor = tier === 4 ? 0xfef3c7 : 0xf8fafc;

  const hullMat = new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.68, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.28, metalness: 0.78 });
  const sailMat = new THREE.MeshStandardMaterial({ color: sailColor, roughness: 0.85, side: THREE.DoubleSide });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, side: THREE.DoubleSide });
  const emblemMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.75 });

  const scale = 0.8 + tier * 0.16;

  // Hull body
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2 * scale, 2.2 * scale, 10.5 * scale), hullMat);
  hull.position.y = 1.2 * scale;
  hull.castShadow = true;
  ship.add(hull);

  // Tapered bow
  const bow = new THREE.Mesh(new THREE.ConeGeometry(3.6 * scale, 5.2 * scale, 4), hullMat);
  bow.rotation.x = -Math.PI * 0.5;
  bow.rotation.y = Math.PI * 0.25;
  bow.position.set(0, 1.3 * scale, -7.2 * scale);
  ship.add(bow);

  // Golden figurehead (sun / lion ring for tier >= 3)
  const fig = new THREE.Mesh(new THREE.TorusGeometry(1.15 * scale, 0.32 * scale, 10, 18), emblemMat);
  fig.position.set(0, 2.5 * scale, -7.6 * scale);
  ship.add(fig);

  // Trim rails
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 10.8 * scale), trimMat);
    rail.position.set(s * 2.55 * scale, 2.45 * scale, 0);
    ship.add(rail);
  }

  // Mast & yardarm
  const mastH = (8.5 + tier * 1.4);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, mastH, 10), hullMat);
  mast.position.set(0, 2.2 * scale + mastH * 0.5, -0.5);
  mast.castShadow = true;
  ship.add(mast);

  // Billowing curved sail
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(7.2 * scale, 5.4 * scale, 6, 4), sailMat);
  const pos = sail.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const bulge = Math.cos((x / (3.6 * scale)) * 1.2) * Math.cos((y / (2.7 * scale)) * 0.9) * 1.1;
    pos.setZ(i, -bulge);
  }
  sail.geometry.computeVertexNormals();
  sail.position.set(0, 2.8 * scale + mastH * 0.45, -1.0);
  ship.add(sail);

  // Jolly Roger flag atop mast
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), flagMat);
  flag.position.set(1.3, 2.2 * scale + mastH - 0.5, -0.5);
  ship.add(flag);

  // Warm deck lantern
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  lantern.position.set(0, 3.6 * scale, 4.4 * scale);
  ship.add(lantern);

  return ship;
}

/** Rolling Sea-Prism Boulder (faceted rock + metallic prism bands) */
export function buildBoulderMesh(radius: number): THREE.Group {
  const g = new THREE.Group();
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(radius, 1),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.15, flatShading: true })
  );
  rock.castShadow = true;
  g.add(rock);
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.96, radius * 0.12, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.72 })
  );
  g.add(band);
  const band2 = band.clone();
  band2.rotation.y = Math.PI * 0.5;
  g.add(band2);
  return g;
}

/** Swinging Marine Gate (high-contrast lethal hazard) */
export function buildSwingingGateMesh(width: number, height: number): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.75 });
  const warnMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.35, roughness: 0.5, metalness: 0.25 });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.78, 0.72), warnMat);
  panel.castShadow = true;
  g.add(panel);
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.32, 0.88), steelMat);
  frameTop.position.y = height * 0.42;
  g.add(frameTop);
  const frameBot = frameTop.clone();
  frameBot.position.y = -height * 0.42;
  g.add(frameBot);
  return g;
}

/** Spinning Onigashima Energy Rotor Blade */
export function buildSpinningBladeMesh(radius: number): THREE.Group {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.75, 1.3, 12),
    new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.35, metalness: 0.82 })
  );
  g.add(hub);
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.75,
  });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(radius * 2, 0.28, 0.68), bladeMat);
  blade.position.y = 0.2;
  g.add(blade);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  glow.position.y = 0.75;
  g.add(glow);
  return g;
}

/** Birdcage String Curtain leaving a glowing safe doorway cutout at `safeX` */
export function buildBirdcageMesh(safeX: number, openingWidth: number): THREE.Group {
  const g = new THREE.Group();
  const wireMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xbe123c, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.88 });
  const safeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 });

  const leftEdge = safeX - openingWidth * 0.5;
  const rightEdge = safeX + openingWidth * 0.5;
  const bridgeMin = -BRIDGE_WIDTH * 0.5;
  const bridgeMax = BRIDGE_WIDTH * 0.5;

  if (leftEdge > bridgeMin + 0.3) {
    const w = leftEdge - bridgeMin;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 4.6, 0.28), wireMat);
    wall.position.set(bridgeMin + w * 0.5, 2.3, 0);
    g.add(wall);
  }
  if (bridgeMax > rightEdge + 0.3) {
    const w = bridgeMax - rightEdge;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 4.6, 0.28), wireMat);
    wall.position.set(rightEdge + w * 0.5, 2.3, 0);
    g.add(wall);
  }

  // Safe archway frame glow
  const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.8, 0.45), safeMat);
  frameL.position.set(leftEdge, 2.4, 0);
  g.add(frameL);
  const frameR = frameL.clone();
  frameR.position.set(rightEdge, 2.4, 0);
  g.add(frameR);
  return g;
}

/** Berry Gold Coin */
export function buildBerryMesh(): THREE.Group {
  const g = new THREE.Group();
  const coin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 0.14, 14),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.42, roughness: 0.22, metalness: 0.9 })
  );
  coin.rotation.x = Math.PI * 0.5;
  g.add(coin);
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.18, 6),
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.25, metalness: 0.95 })
  );
  core.rotation.x = Math.PI * 0.5;
  g.add(core);
  return g;
}

/** Geppo Wind Ring */
export function buildWindRingMesh(): THREE.Group {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.45, 0.18, 10, 22),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.85, roughness: 0.2, metalness: 0.4 })
  );
  g.add(ring);
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(1.05, 0.08, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75 })
  );
  g.add(inner);
  return g;
}

/** Coup de Burst Cannon Launcher */
export function buildCannonLauncherMesh(): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.88 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.65, 1.8), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 }));
  base.position.y = 0.32;
  g.add(base);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 2.3, 14), ironMat);
  barrel.position.set(0, 0.95, -0.2);
  barrel.rotation.x = Math.PI * 0.33;
  g.add(barrel);
  const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.1, 8, 14), brassMat);
  muzzle.position.set(0, 1.52, -1.16);
  muzzle.rotation.x = -Math.PI * 0.17;
  g.add(muzzle);
  return g;
}

/** Devil Fruit Treasure Chest */
export function buildFruitChestMesh(fruitType: DevilFruitType): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.72 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.24, metalness: 0.9 });
  const fruitCol = fruitType === 'FLAME' ? 0xf97316 : fruitType === 'ICE' ? 0x38bdf8 : fruitType === 'LIGHT' ? 0xfef08a : 0xc084fc;
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.78, 0.96), woodMat);
  base.position.y = 0.39;
  base.castShadow = true;
  g.add(base);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.16, 1.02), goldMat);
  trim.position.y = 0.75;
  g.add(trim);
  const orb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.36, 1),
    new THREE.MeshStandardMaterial({ color: fruitCol, emissive: fruitCol, emissiveIntensity: 0.75, roughness: 0.25 })
  );
  orb.position.y = 1.32;
  g.add(orb);
  return g;
}

/** Road Poneglyph Crimson Monolith */
export function buildPoneglyphMesh(): THREE.Group {
  const g = new THREE.Group();
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 2.3, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0x7f1d1d, emissiveIntensity: 0.48, roughness: 0.52, metalness: 0.18 })
  );
  slab.position.y = 1.15;
  slab.castShadow = true;
  g.add(slab);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.25, 0.08, 8, 22),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  ring.position.y = 1.4;
  g.add(ring);
  return g;
}

/** Den Den Mushi Checkpoint Post */
export function buildCheckpointMesh(): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 2.6, 10),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.72 })
  );
  pole.position.y = 1.3;
  g.add(pole);
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(1.4, 0.14, 8, 20, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x15803d, emissiveIntensity: 0.55, roughness: 0.3 })
  );
  arch.position.y = 2.6;
  g.add(arch);
  return g;
}

/** Monumental Pursuer Wave spanning the bridge width */
export function buildPursuerWall(saga: SagaConfig): THREE.Group {
  const g = new THREE.Group();
  const primaryMat = new THREE.MeshStandardMaterial({
    color: saga.palette.pursuerColor,
    emissive: saga.palette.pursuerEmissive,
    emissiveIntensity: 0.65,
    roughness: 0.42,
    metalness: 0.25,
    transparent: true,
    opacity: 0.9,
  });
  const core = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_WIDTH * 1.9, 9.5, 5.5), primaryMat);
  core.position.y = 4.2;
  g.add(core);

  // Rolling crest spheres across the wave top for menacing silhouette
  const crestMat = new THREE.MeshStandardMaterial({
    color: saga.palette.pursuerEmissive,
    emissive: saga.palette.pursuerEmissive,
    emissiveIntensity: 0.95,
    roughness: 0.35,
  });
  for (let i = -4; i <= 4; i++) {
    const orb = new THREE.Mesh(new THREE.DodecahedronGeometry(2.1 + Math.abs(i % 2) * 0.85, 1), crestMat);
    orb.position.set(i * 2.8, 3.0 + ((i + 5) % 3) * 1.9, -2.5);
    g.add(orb);
  }
  return g;
}

/** Distant animated ocean surface with custom PBR vertex waves */
export function buildAnimatedOcean(
  saga: SagaConfig
): { mesh: THREE.Mesh; uniforms: { uTime: { value: number } } } {
  const uniforms = { uTime: { value: 0 } };
  const geo = new THREE.PlaneGeometry(360, 420, 32, 32);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshStandardMaterial({
    color: saga.palette.oceanColor,
    emissive: saga.palette.oceanDeep,
    emissiveIntensity: 0.35,
    roughness: 0.24,
    metalness: 0.42,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.y += sin(position.x * 0.08 + uTime * 1.5) * 0.65 + cos(position.z * 0.06 + uTime * 1.2) * 0.55;`
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -4.2;
  mesh.receiveShadow = true;
  return { mesh, uniforms };
}
