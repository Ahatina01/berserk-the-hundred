import * as THREE from 'three';
import { boxMesh, coneMesh, cylMesh } from '../utils/geometry';
import { basic, lambert } from '../utils/materials';

const C = {
  blue: 0x3a5875,
  blueDark: 0x26394d,
  blueLight: 0x527795,
  blueEdge: 0x6c91ad,
  steel: 0x5d666d,
  steelDark: 0x343b41,
  gold: 0x8a7040,
  goldLight: 0xa88c55,
  leather: 0x2e241c,
  cloth: 0x25272a,
  chain: 0x41474c,
  chainDark: 0x2b3034,
  skin: 0x9a7359,
  eye: 0x9c3b25,
};

export interface SamsonRig {
  body: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  handL: THREE.Group;
  handR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  flailHandle: THREE.Group;
  shieldGroup: THREE.Group;
}

export class SamsonModel {
  readonly group = new THREE.Group();
  readonly rig: SamsonRig;
  readonly chainGroup = new THREE.Group();
  readonly ball = new THREE.Group();
  readonly chainLinks: THREE.Mesh[] = [];
  readonly linkCount = 20;
  private readonly chainLinkGeometry: THREE.TorusGeometry;
  private readonly chainMaterial: THREE.MeshLambertMaterial;
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly twistQuat = new THREE.Quaternion();
  private readonly twistEuler = new THREE.Euler();
  private readonly axisZ = new THREE.Vector3(0, 0, 1);

  constructor() {
    this.group.name = 'Samson';
    const body = new THREE.Group();
    body.scale.setScalar(1.42);
    this.group.add(body);

    const hips = new THREE.Group();
    hips.position.set(0, 1.12, 0);
    body.add(hips);

    // hips and armoured skirt
    boxMesh(hips, 0.5, 0.26, 0.32, C.blueDark, 0, 0, 0);
    boxMesh(hips, 0.56, 0.1, 0.36, C.gold, 0, 0.12, 0);
    boxMesh(hips, 0.23, 0.4, 0.05, C.cloth, -0.2, -0.25, 0.15, 0.04, 0, 0.08);
    boxMesh(hips, 0.23, 0.44, 0.05, C.cloth, 0.2, -0.27, 0.15, -0.04, 0, -0.08);
    boxMesh(hips, 0.5, 0.4, 0.05, C.cloth, 0, -0.27, -0.17, -0.06, 0, 0);

    // massive legs
    const legL = new THREE.Group();
    legL.position.set(-0.2, -0.1, 0);
    hips.add(legL);
    const legR = new THREE.Group();
    legR.position.set(0.2, -0.1, 0);
    hips.add(legR);

    for (const [leg, side] of [
      [legL, -1],
      [legR, 1],
    ] as const) {
      cylMesh(leg, 0.13, 0.16, 0.4, 6, C.blueDark, 0, -0.24, 0);
      boxMesh(leg, 0.25, 0.34, 0.28, C.blue, 0, -0.33, 0.01);
      boxMesh(leg, 0.28, 0.07, 0.32, C.gold, 0, -0.46, 0.01);
      const knee = new THREE.Group();
      knee.position.set(0, -0.53, 0);
      leg.add(knee);
      boxMesh(knee, 0.27, 0.2, 0.12, C.blueLight, 0, -0.01, 0.12, -0.12, 0, 0);
      cylMesh(knee, 0.1, 0.12, 0.38, 6, C.blueDark, 0, -0.23, 0);
      boxMesh(knee, 0.21, 0.35, 0.23, C.blue, 0, -0.24, 0);
      boxMesh(knee, 0.24, 0.08, 0.26, C.steelDark, 0, -0.41, 0.01);
      boxMesh(knee, 0.25, 0.13, 0.43, C.steelDark, 0, -0.5, 0.08);
      boxMesh(knee, 0.2, 0.08, 0.17, C.blueLight, 0, -0.42, 0.25, -0.18, 0, 0);
      if (side > 0) {
        boxMesh(knee, 0.06, 0.16, 0.03, C.gold, 0.05, -0.18, 0.13);
      }
    }

    // torso — towering slab of blue steel
    const torso = new THREE.Group();
    torso.position.set(0, 0.22, 0);
    hips.add(torso);
    boxMesh(torso, 0.46, 0.28, 0.3, C.leather, 0, 0, 0);
    boxMesh(torso, 0.72, 0.62, 0.44, C.blueDark, 0, 0.4, 0);
    boxMesh(torso, 0.68, 0.53, 0.08, C.blue, 0, 0.43, 0.23);
    boxMesh(torso, 0.16, 0.45, 0.04, C.gold, 0, 0.4, 0.27);
    boxMesh(torso, 0.52, 0.07, 0.04, C.goldLight, 0, 0.6, 0.27);
    boxMesh(torso, 0.8, 0.13, 0.5, C.gold, 0, 0.72, 0);
    boxMesh(torso, 0.32, 0.09, 0.32, C.steelDark, 0, 0.79, 0);
    // blue tabard
    boxMesh(torso, 0.46, 0.7, 0.04, C.blueDark, 0, -0.32, 0.19, 0.03, 0, 0);
    boxMesh(torso, 0.08, 0.5, 0.02, C.gold, 0, -0.3, 0.215, 0.03, 0, 0);
    // tattered back cape
    boxMesh(torso, 0.66, 0.8, 0.04, 0x24201b, 0, -0.42, -0.2, 0.05, 0, 0);
    boxMesh(torso, 0.3, 0.5, 0.035, 0x1d1a17, -0.25, -0.94, -0.24, 0.13, 0, 0.07);
    boxMesh(torso, 0.27, 0.42, 0.035, 0x1d1a17, 0.24, -0.9, -0.23, 0.16, 0, -0.09);

    // head — horned great helm
    const head = new THREE.Group();
    head.position.set(0, 0.82, 0.02);
    torso.add(head);
    cylMesh(head, 0.1, 0.12, 0.15, 6, C.skin, 0, 0.02, 0);
    boxMesh(head, 0.34, 0.32, 0.33, C.blueDark, 0, 0.24, 0);
    boxMesh(head, 0.37, 0.08, 0.36, C.blue, 0, 0.4, 0);
    boxMesh(head, 0.31, 0.055, 0.03, 0x08090a, 0, 0.24, 0.17);
    boxMesh(head, 0.08, 0.22, 0.02, C.gold, 0, 0.23, 0.18);
    boxMesh(head, 0.34, 0.06, 0.3, C.goldLight, 0, 0.1, 0);
    // cheek guards with fangs
    boxMesh(head, 0.06, 0.22, 0.12, C.blueLight, -0.19, 0.13, 0.06);
    boxMesh(head, 0.06, 0.22, 0.12, C.blueLight, 0.19, 0.13, 0.06);
    coneMesh(head, 0.055, 0.18, 4, C.gold, -0.16, -0.02, 0.12, Math.PI, 0, 0);
    coneMesh(head, 0.055, 0.18, 4, C.gold, 0.16, -0.02, 0.12, Math.PI, 0, 0);
    // horns
    coneMesh(head, 0.12, 0.56, 5, C.gold, -0.27, 0.46, 0, 0, 0, -0.62);
    coneMesh(head, 0.12, 0.56, 5, C.gold, 0.27, 0.46, 0, 0, 0, 0.62);
    coneMesh(head, 0.09, 0.38, 5, C.steelDark, -0.38, 0.58, 0, 0, 0, -0.9);
    coneMesh(head, 0.09, 0.38, 5, C.steelDark, 0.38, 0.58, 0, 0, 0, 0.9);
    // crest
    boxMesh(head, 0.04, 0.18, 0.5, C.blueEdge, 0, 0.48, -0.05);
    // burning eyes
    const eyeMat = basic(C.eye, { additive: false, depthWrite: false });
    const eyeGeo = new THREE.PlaneGeometry(0.055, 0.016);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.075, 0.245, 0.187);
    head.add(eyeL);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.075, 0.245, 0.187);
    head.add(eyeR);

    // arms
    const shoulderL = new THREE.Group();
    shoulderL.position.set(-0.46, 0.58, 0);
    torso.add(shoulderL);
    const shoulderR = new THREE.Group();
    shoulderR.position.set(0.46, 0.58, 0);
    torso.add(shoulderR);

    function pauldron(parent: THREE.Group, side: number): void {
      boxMesh(parent, 0.4, 0.23, 0.46, C.blueDark, side * 0.08, 0.03, 0, 0, 0, side * -0.18);
      boxMesh(parent, 0.42, 0.1, 0.48, C.blue, side * 0.1, 0.16, 0, 0, 0, side * -0.25);
      boxMesh(parent, 0.08, 0.06, 0.4, C.gold, side * 0.26, 0.1, 0, 0, 0, side * -0.2);
      coneMesh(parent, 0.11, 0.38, 5, C.gold, side * 0.2, 0.27, -0.02, 0, 0, side * -0.35);
      coneMesh(parent, 0.07, 0.26, 5, C.steelDark, side * 0.3, 0.16, -0.14, 0, 0, side * -0.6);
    }
    pauldron(shoulderL, -1);
    pauldron(shoulderR, 1);

    let leftElbow!: THREE.Group;
    let rightElbow!: THREE.Group;
    let leftHand!: THREE.Group;
    let rightHand!: THREE.Group;
    let shieldGroup!: THREE.Group;
    const flailHandle = new THREE.Group();

    for (const [shoulder, side] of [
      [shoulderL, -1],
      [shoulderR, 1],
    ] as const) {
      cylMesh(shoulder, 0.1, 0.13, 0.36, 6, C.blueDark, side * 0.02, -0.2, 0);
      boxMesh(shoulder, 0.24, 0.3, 0.26, C.blue, side * 0.02, -0.26, 0);
      const elbow = new THREE.Group();
      elbow.position.set(side * 0.02, -0.44, 0);
      shoulder.add(elbow);
      cylMesh(elbow, 0.09, 0.1, 0.3, 6, C.steelDark, 0, -0.16, 0);
      boxMesh(elbow, 0.22, 0.3, 0.24, C.blueDark, 0, -0.2, 0);
      boxMesh(elbow, 0.24, 0.06, 0.26, C.gold, 0, -0.08, 0.01);
      const hand = new THREE.Group();
      hand.position.set(0, -0.36, 0);
      elbow.add(hand);
      boxMesh(hand, 0.17, 0.17, 0.18, C.steelDark, 0, -0.02, 0);

      if (side < 0) {
        // tower shield — unmistakably Samson
        const shield = new THREE.Group();
        shield.position.set(-0.24, -0.15, 0.16);
        hand.add(shield);
        boxMesh(shield, 0.7, 1.05, 0.08, C.blueDark, 0, 0.05, 0);
        boxMesh(shield, 0.62, 0.95, 0.1, C.blue, 0, 0.05, 0.02);
        boxMesh(shield, 0.1, 1.1, 0.11, C.gold, 0, 0.05, 0.03);
        boxMesh(shield, 0.72, 0.1, 0.11, C.gold, 0, 0.5, 0.03);
        boxMesh(shield, 0.72, 0.1, 0.11, C.gold, 0, -0.4, 0.03);
        boxMesh(shield, 0.26, 0.26, 0.02, C.goldLight, 0, 0.18, 0.085, 0, 0, Math.PI / 4);
        coneMesh(shield, 0.22, 0.15, 6, C.steelDark, 0, 0.08, 0.12, Math.PI / 2, 0, 0);
        coneMesh(shield, 0.06, 0.22, 4, C.steel, 0, 0.62, 0.03, 0, 0, 0);
        coneMesh(shield, 0.06, 0.22, 4, C.steel, 0.36, 0.18, 0.03, 0, 0, -Math.PI / 2);
        coneMesh(shield, 0.06, 0.22, 4, C.steel, 0, -0.53, 0.03, Math.PI, 0, 0);
        leftElbow = elbow;
        leftHand = hand;
        shieldGroup = shield;
      } else {
        rightElbow = elbow;
        rightHand = hand;
        hand.add(flailHandle);
        flailHandle.position.set(0, -0.03, 0.05);
        cylMesh(flailHandle, 0.03, 0.045, 0.5, 5, C.leather, 0, 0.04, 0);
        boxMesh(flailHandle, 0.07, 0.07, 0.07, C.gold, 0, -0.2, 0);
        boxMesh(flailHandle, 0.1, 0.06, 0.1, C.gold, 0, 0.25, 0);
      }
    }

    // Chain and spiked ball, rendered in the container's local space.
    this.group.add(this.chainGroup);
    this.chainLinkGeometry = new THREE.TorusGeometry(0.105, 0.03, 4, 6);
    this.chainMaterial = lambert(C.chain);
    for (let i = 0; i < this.linkCount; i++) {
      const link = new THREE.Mesh(this.chainLinkGeometry, this.chainMaterial);
      link.frustumCulled = false;
      this.chainLinks.push(link);
      this.chainGroup.add(link);
    }
    // spiked iron ball
    const ballGeo = new THREE.IcosahedronGeometry(0.33, 0);
    const ballMesh = new THREE.Mesh(ballGeo, lambert(C.steelDark));
    this.ball.add(ballMesh);
    const spikeGeo = new THREE.ConeGeometry(0.11, 0.28, 5);
    const spikeMat = lambert(C.steel);
    const spikeDirections = [
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.7, 0.7],
      [0, 0.7, -0.7],
    ] as const;
    for (const [x, y, z] of spikeDirections) {
      const spike = new THREE.Mesh(spikeGeo, spikeMat);
      const dir = new THREE.Vector3(x, y, z).normalize();
      spike.position.copy(dir).multiplyScalar(0.38);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this.ball.add(spike);
    }
    // dark iron ring around the ball
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 4, 8), lambert(C.gold));
    band.rotation.x = Math.PI / 2;
    this.ball.add(band);
    this.chainGroup.add(this.ball);
    this.ball.position.set(0.9, 0.8, -1.4);

    this.rig = {
      body,
      hips,
      torso,
      head,
      shoulderL,
      shoulderR,
      elbowL: leftElbow,
      elbowR: rightElbow,
      handL: leftHand,
      handR: rightHand,
      legL,
      legR,
      kneeL: legL.children.find((c) => c instanceof THREE.Group) as THREE.Group,
      kneeR: legR.children.find((c) => c instanceof THREE.Group) as THREE.Group,
      flailHandle,
      shieldGroup,
    };

    this.setVisible(true);
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  /**
   * Update chain links along a quadratic curve from the hand to the ball.
   * `sag` gives the chain weight; high values droop, low values go taut.
   */
  updateChain(handLocal: THREE.Vector3, ballLocal: THREE.Vector3, sag: number, time: number): void {
    this.ball.position.copy(ballLocal);
    this.ball.rotation.y = time * 6.5;
    this.ball.rotation.x = time * 3.1;

    const count = this.linkCount;
    const control = this.tmpA.copy(handLocal).add(ballLocal).multiplyScalar(0.5);
    control.y -= sag;
    control.x += Math.sin(time * 2.3) * sag * 0.12;
    control.z += Math.cos(time * 1.9) * sag * 0.08;

    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const inv = 1 - t;
      // quadratic bezier
      const x = inv * inv * handLocal.x + 2 * inv * t * control.x + t * t * ballLocal.x;
      const y = inv * inv * handLocal.y + 2 * inv * t * control.y + t * t * ballLocal.y;
      const z = inv * inv * handLocal.z + 2 * inv * t * control.z + t * t * ballLocal.z;

      const t2 = Math.min(1, t + 0.02);
      const inv2 = 1 - t2;
      this.tmpDir.set(
        inv2 * inv2 * handLocal.x + 2 * inv2 * t2 * control.x + t2 * t2 * ballLocal.x - x,
        inv2 * inv2 * handLocal.y + 2 * inv2 * t2 * control.y + t2 * t2 * ballLocal.y - y,
        inv2 * inv2 * handLocal.z + 2 * inv2 * t2 * control.z + t2 * t2 * ballLocal.z - z,
      );
      if (this.tmpDir.lengthSq() < 1e-6) this.tmpDir.set(0, 1, 0);
      this.tmpDir.normalize();

      const link = this.chainLinks[i];
      link.position.set(x, y, z);
      this.tmpQuat.setFromUnitVectors(this.axisZ, this.tmpDir);
      link.quaternion.copy(this.tmpQuat);
      if (i % 2 === 0) {
        this.tmpB.copy(this.tmpDir).multiplyScalar(Math.PI * 0.5);
        this.twistEuler.set(this.tmpB.x, this.tmpB.y, this.tmpB.z);
        this.twistQuat.setFromEuler(this.twistEuler);
        link.quaternion.multiply(this.twistQuat);
      }
      link.scale.setScalar(0.95 + Math.sin(i * 1.7) * 0.04);
    }
  }

  /** Local-space hand anchor of the flail. */
  getFlailHandLocal(out: THREE.Vector3): THREE.Vector3 {
    this.rig.flailHandle.getWorldPosition(out);
    this.group.worldToLocal(out);
    return out;
  }

  getBallWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.ball.getWorldPosition(out);
    return out;
  }

  setEyesGlow(intensity: number): void {
    const child = this.rig.head.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.material === basic(C.eye));
    if (!child) return;
    const material = child.material as THREE.MeshBasicMaterial;
    material.transparent = intensity < 1;
    material.opacity = intensity;
  }
}
