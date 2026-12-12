import * as THREE from '../../lib/three.module.js';
import { assets } from '../core/assets.js';
import { sound } from '../core/audio.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function randRange(a, b) {
  return a + Math.random() * (b - a);
}

// Build an ornate non-rectangular 3D sculpted sword mesh
function createSculptedSword3D(kind = 'milky') {
  const group = new THREE.Group();
  const isVoid = kind === 'void';
  const isTwilight = kind === 'twilight';

  const bladeColor = isVoid ? 0x1e1038 : isTwilight ? 0xfb7185 : 0x7dd3fc;
  const edgeEmissive = isVoid ? 0xa855f7 : isTwilight ? 0xf59e0b : 0x38bdf8;
  const width = isVoid ? 0.14 : isTwilight ? 0.34 : 0.26;
  const bladeLen = isTwilight ? 3.8 : 3.2;

  // Tapered diamond-beveled blade shape extruded cleanly
  const shape = new THREE.Shape();
  shape.moveTo(0, bladeLen); // razor tip
  shape.lineTo(width, bladeLen * 0.72);
  shape.lineTo(width * 0.75, 0);
  shape.lineTo(-width * 0.75, 0);
  shape.lineTo(-width, bladeLen * 0.72);
  shape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  bladeGeo.center();

  const bladeMat = new THREE.MeshStandardMaterial({
    color: bladeColor,
    emissive: edgeEmissive,
    emissiveIntensity: isVoid ? 0.85 : 1.15,
    metalness: 0.75,
    roughness: 0.2
  });
  const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
  bladeMesh.position.y = bladeLen * 0.45;
  group.add(bladeMesh);

  // Crescent crossguard (Torus arc)
  const guardGeo = new THREE.TorusGeometry(width * 2.1, 0.06, 8, 18, Math.PI);
  const guardMat = new THREE.MeshStandardMaterial({
    color: isVoid ? 0x312e81 : 0xfbbf24,
    emissive: edgeEmissive,
    emissiveIntensity: 0.5,
    metalness: 0.9,
    roughness: 0.25
  });
  const guard = new THREE.Mesh(guardGeo, guardMat);
  guard.rotation.z = Math.PI;
  guard.position.y = -0.15;
  group.add(guard);

  // Hilt & crystal pommel
  const hilt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, 0.75, 8),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })
  );
  hilt.position.y = -0.55;
  group.add(hilt);

  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshBasicMaterial({ color: edgeEmissive })
  );
  gem.position.y = -0.95;
  group.add(gem);

  // Orient forward along +Z for lookAt
  group.rotation.x = Math.PI / 2;
  return group;
}

function createStarCrystalMesh(color = 0x5ce1e6, scale = 0.45) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color });
  const a = new THREE.Mesh(new THREE.OctahedronGeometry(scale, 0), mat);
  a.scale.set(0.5, 1.5, 0.5);
  const b = new THREE.Mesh(new THREE.OctahedronGeometry(scale, 0), mat);
  b.scale.set(1.5, 0.5, 0.5);
  g.add(a, b);
  return g;
}

function createArrowMesh3D(color = 0xfbbf24) {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
  );
  shaft.rotation.x = Math.PI / 2;
  const head = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.5, 4),
    new THREE.MeshBasicMaterial({ color })
  );
  head.rotation.x = Math.PI / 2;
  head.position.z = 0.9;
  g.add(shaft, head);
  return g;
}

export class Battle3DEngine {
  constructor(container, state, uiHooks) {
    this.container = container;
    this.state = state;
    this.ui = uiHooks;

    this.running = false;
    this.rafId = null;
    this.lastTime = 0;

    this.keys = {};
    this.pointerLocked = false;
    this.isDragging = false;

    // Three.js scene objects
    this.scene = null;
    this.renderer = null;
    this.camera = null;
    this.cameraRight = null; // for Galaxy Severance split screen

    // Players in 3D arena (radius 24)
    this.arenaRadius = 24;
    this.pLeft = { pos: new THREE.Vector3(0, 1.8, 14), velY: 0, yaw: 0, pitch: 0.08, invuln: 0, dashCd: 0 };
    this.pRight = { pos: new THREE.Vector3(8, 1.8, 14), velY: 0, yaw: 0, pitch: 0.08, invuln: 0 };

    // Boss 3D rig
    this.bossPos = new THREE.Vector3(0, 6.2, -16);
    this.bossGroup = null;
    this.bossSpriteMat = null;
    this.bossShieldMesh = null;
    this.bossRings = [];
    this.bossFlash = 0;

    // Player shooting & rhythm bar
    this.rhythmPos = 0;
    this.rhythmDir = 1;
    this.ammoRemaining = 4;
    this.reloadTimer = 0;
    this.playerShots = [];

    // Boss real-time skill scheduler
    this.skillCooldown = 1.6;
    this.activeSkill = null;
    this.projectiles = [];
    this.blackHoles = [];
    this.twilightTelegraphs = [];
    this.twilightSlashes = [];
    this.lasers = [];
    this.comets = [];
    this.voidTrails = [];
    this.cornerZones = [];
    this.cornerSafeActive = false;
    this.cornerBlinkTimer = 0;
    this.splitActive = false;
    this.splitTimer = 0;
    this.bhCapture = null;

    this.texCache = {};

    this._onKeyDown = (e) => this.handleKeyDown(e);
    this._onKeyUp = (e) => { this.keys[e.code] = false; };
    this._onMouseMove = (e) => this.handleMouseMove(e);
    this._onMouseDown = (e) => this.handleMouseDown(e);
    this._onMouseUp = () => { this.isDragging = false; };
    this._onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer?.domElement;
      this.ui.setFpsLockPrompt(!this.pointerLocked);
    };
    this._onResize = () => this.resize();
  }

  makeCanvasTexture(canvasOrImg) {
    if (!canvasOrImg) return null;
    const tex = new THREE.Texture(canvasOrImg);
    tex.needsUpdate = true;
    return tex;
  }

  start() {
    this.running = true;
    this.initScene();
    this.resize();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mouseup', this._onMouseUp);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    window.addEventListener('resize', this._onResize);

    this.ammoRemaining = this.state.getStrikesForTurn();
    this.ui.updateFpsRhythm(this.rhythmPos, this.ammoRemaining);
    this.ui.setFpsLockPrompt(true);

    this.lastTime = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  destroy() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mouseup', this._onMouseUp);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    window.removeEventListener('resize', this._onResize);
    if (document.pointerLockElement === this.renderer?.domElement) {
      document.exitPointerLock?.();
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.container.innerHTML = '';
    }
    this.ui.hideBlackHolePrompt();
    this.ui.hideSplitOverlay();
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030510);
    this.scene.fog = new THREE.FogExp2(0x05081a, 0.012);

    const w = this.container.clientWidth || 960;
    const h = this.container.clientHeight || 540;
    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.1, 300);
    this.cameraRight = new THREE.PerspectiveCamera(72, (w / 2) / h, 0.1, 300);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.setScissorTest(true);
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('mousedown', this._onMouseDown);

    // Lighting
    this.scene.add(new THREE.AmbientLight(0x88aaff, 1.1));
    const keyLight = new THREE.PointLight(0x5ce1e6, 2.8, 90);
    keyLight.position.set(0, 18, -10);
    this.scene.add(keyLight);
    const rimLight = new THREE.PointLight(0xa855f7, 2.4, 90);
    rimLight.position.set(-14, 10, 12);
    this.scene.add(rimLight);

    // Starfield dome
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(1800 * 3);
    for (let i = 0; i < 1800; i++) {
      const r = randRange(50, 160);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(randRange(-1, 1));
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcffafe, size: 0.45 })));

    // Floating Astral Arena Floor
    const floorGeo = new THREE.CircleGeometry(this.arenaRadius, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x091128,
      emissive: 0x0f172a,
      roughness: 0.4,
      metalness: 0.6
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // Glowing arena boundary rings
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x5ce1e6, side: THREE.DoubleSide });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(this.arenaRadius - 0.3, this.arenaRadius, 64), ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.03;
    this.scene.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(8.8, 9.0, 48),
      new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.02;
    this.scene.add(innerRing);

    // 4 Corner Sanctuary Zones (for Final Strike green safe corners)
    const cCoords = [[-16, -16], [16, -16], [-16, 16], [16, 16]];
    this.cornerZones = cCoords.map(([cx, cz]) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(3.6, 3.6, 0.14, 24),
        new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.0 })
      );
      m.position.set(cx, 0.08, cz);
      this.scene.add(m);
      return m;
    });

    // Textures
    this.texCache.astra = this.makeCanvasTexture(assets.sprites.astra);
    this.texCache.astraAwakened = this.makeCanvasTexture(assets.sprites.astraAwakened);
    this.texCache.blackhole = this.makeCanvasTexture(assets.sprites.blackhole);

    // Boss Astra 3D Rig
    this.bossGroup = new THREE.Group();
    this.bossGroup.position.copy(this.bossPos);
    this.bossSpriteMat = new THREE.SpriteMaterial({ map: this.texCache.astra, transparent: true });
    const bossSprite = new THREE.Sprite(this.bossSpriteMat);
    bossSprite.scale.set(9.5, 9.5, 1);
    this.bossGroup.add(bossSprite);

    // Orbiting constellation rings around Astra
    [5.2, 6.6].forEach((rad, i) => {
      const rMesh = new THREE.Mesh(
        new THREE.TorusGeometry(rad, 0.06, 8, 48),
        new THREE.MeshBasicMaterial({ color: i === 0 ? 0x5ce1e6 : 0xa855f7, transparent: true, opacity: 0.6 })
      );
      this.bossGroup.add(rMesh);
      this.bossRings.push(rMesh);
    });

    // Disguised Shield barrier sphere
    this.bossShieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(5.6, 1),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.35 })
    );
    if (!this.state.shieldBroken) this.bossGroup.add(this.bossShieldMesh);

    this.scene.add(this.bossGroup);
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || 960;
    const h = this.container.clientHeight || 540;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  handleMouseDown(e) {
    if (!this.running) return;
    if (e.button === 0) {
      if (!this.pointerLocked && this.renderer?.domElement.requestPointerLock) {
        try { this.renderer.domElement.requestPointerLock(); } catch {}
      }
      this.isDragging = true;
      this.fireRhythmShot();
    }
  }

  handleMouseMove(e) {
    if (!this.running) return;
    if (!this.pointerLocked && !this.isDragging) return;
    const sens = 0.0024;
    this.pLeft.yaw -= e.movementX * sens;
    this.pLeft.pitch = clamp(this.pLeft.pitch - e.movementY * sens, -1.1, 1.1);
  }

  handleKeyDown(e) {
    this.keys[e.code] = true;

    if (e.code === 'KeyP' && this.bhCapture) {
      e.preventDefault();
      this.pressBlackHoleEscape();
      return;
    }

    if (e.code === 'KeyE') {
      this.fireRhythmShot();
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.triggerDash();
    }
    if (e.code === 'Digit1') this.ui.useQuickItem('apple');
    if (e.code === 'Digit2') this.ui.useQuickItem('attack');
    if (e.code === 'Digit3') this.ui.useQuickItem('defense');
    if (e.code === 'Digit4') this.ui.useQuickItem('potion');
  }

  triggerDash() {
    if (this.pLeft.dashCd > 0) return;
    this.pLeft.dashCd = 1.1;
    this.pLeft.invuln = Math.max(this.pLeft.invuln, 0.25);
    const fwd = new THREE.Vector3(-Math.sin(this.pLeft.yaw), 0, -Math.cos(this.pLeft.yaw));
    this.pLeft.pos.addScaledVector(fwd, 5.5);
    sound.tone(520, 0.08, 'sine', 0.08, 860);
  }

  fireRhythmShot() {
    if (this.state.finished || this.reloadTimer > 0 || this.ammoRemaining <= 0) return;

    const d = Math.abs(this.rhythmPos - 0.5);
    let mult = 1.0;
    let label = '빗나감 ×1.0';
    let color = 0x94a3b8;
    if (d <= 0.035) { mult = Number(this.state.cfg.multBlack) || 10.2; label = `완벽 심연 ×${mult}`; color = 0xffffff; }
    else if (d <= 0.115) { mult = Number(this.state.cfg.multRed) || 5.8; label = `붉은 섬광 ×${mult}`; color = 0xfb7185; }
    else if (d <= 0.265) { mult = Number(this.state.cfg.multYellow) || 3.7; label = `노란 일격 ×${mult}`; color = 0xfacc15; }
    else if (d <= 0.425) { mult = Number(this.state.cfg.multGreen) || 1.5; label = `초록 베기 ×${mult}`; color = 0x34d399; }

    this.ammoRemaining--;
    if (this.ammoRemaining <= 0) {
      this.reloadTimer = 1.65;
    }

    // Spawn 3D starlight lance toward Astra (auto-guided within generous FPS cone)
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pLeft.pitch, this.pLeft.yaw, 0, 'YXZ'));
    const toBoss = this.bossGroup.position.clone().sub(this.pLeft.pos).normalize();
    if (dir.dot(toBoss) > 0.78) dir.lerp(toBoss, 0.85).normalize();

    const mesh = createArrowMesh3D(color);
    mesh.position.copy(this.pLeft.pos).addScaledVector(dir, 1.0);
    mesh.lookAt(mesh.position.clone().add(dir));
    this.scene.add(mesh);

    this.playerShots.push({ mesh, vel: dir.multiplyScalar(55), mult, label, life: 1.5 });
    sound.playHit(mult);
    this.ui.updateFpsRhythm(this.rhythmPos, this.ammoRemaining, label);
  }

  pressBlackHoleEscape() {
    if (!this.bhCapture) return;
    this.bhCapture.presses++;
    sound.tone(440 + this.bhCapture.presses * 130, 0.08, 'triangle', 0.14);
    this.ui.updateBlackHolePrompt(this.bhCapture.presses, this.bhCapture.ticks);
    if (this.bhCapture.presses >= 3) {
      const hole = this.bhCapture.hole;
      const wasWeak = this.bhCapture.isWeak;
      this.bhCapture = null;
      this.ui.hideBlackHolePrompt();
      if (!wasWeak) {
        this.ui.showToast('✦ 블랙홀 탈출! 3D 공간으로 휘어진 별 50개 방출!');
        this.spawn50CurvedStars3D(hole.pos);
      }
      this.removeBlackHole(hole);
    }
  }

  removeBlackHole(hole) {
    this.scene.remove(hole.mesh);
    this.blackHoles = this.blackHoles.filter((b) => b !== hole);
  }

  update(dt) {
    this.state.update(dt);
    if (this.state.finished) return;

    // Rhythm bar oscillation
    const rSpd = 1.35 * (Number(this.state.cfg.rhythmSpeed) || 1.0);
    this.rhythmPos += this.rhythmDir * rSpd * dt;
    if (this.rhythmPos >= 1) { this.rhythmPos = 1; this.rhythmDir = -1; }
    if (this.rhythmPos <= 0) { this.rhythmPos = 0; this.rhythmDir = 1; }

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.ammoRemaining = this.state.getStrikesForTurn();
      }
    }
    this.ui.updateFpsRhythm(this.rhythmPos, this.ammoRemaining);

    // Boss visual update
    const t = performance.now() * 0.001;
    this.bossGroup.position.y = this.bossPos.y + Math.sin(t * 2.0) * 0.6;
    this.bossGroup.position.x = Math.sin(t * 0.7) * 2.5;
    this.bossRings[0].rotation.x += dt * 0.9;
    this.bossRings[0].rotation.y += dt * 0.6;
    this.bossRings[1].rotation.y -= dt * 1.1;

    if (this.state.getCurrentPhase() >= 3 && this.texCache.astraAwakened) {
      this.bossSpriteMat.map = this.texCache.astraAwakened;
    }
    if (this.state.shieldBroken && this.bossShieldMesh.parent) {
      this.bossGroup.remove(this.bossShieldMesh);
    }
    if (this.bossFlash > 0) {
      this.bossFlash -= dt;
      this.bossSpriteMat.color.setHex(0xff99aa);
    } else {
      this.bossSpriteMat.color.setHex(0xffffff);
    }

    // Player movement
    this.updateFPSMovement(dt);

    // Player shots -> Boss hit
    for (let i = this.playerShots.length - 1; i >= 0; i--) {
      const s = this.playerShots[i];
      s.life -= dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      if (s.mesh.position.distanceTo(this.bossGroup.position) < 4.5) {
        this.state.applyPlayerAttack(s.mult, s.label);
        this.bossFlash = 0.12;
        this.scene.remove(s.mesh);
        this.playerShots.splice(i, 1);
        continue;
      }
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.playerShots.splice(i, 1);
      }
    }

    // Boss real-time skill scheduler
    if (!this.activeSkill) {
      this.skillCooldown -= dt;
      if (this.skillCooldown <= 0) {
        const nextId = this.state.pickNextSkillId();
        this.launchSkill3D(nextId);
      }
    } else {
      this.updateActiveSkill3D(dt);
    }

    this.updateBlackHoles3D(dt);
    this.updateTwilight3D(dt);
    this.updateLasers3D(dt);
    this.updateComets3D(dt);
    this.updateProjectiles3D(dt);

    this.ui.updateHud();
  }

  updateFPSMovement(dt) {
    const moveSpd = (Number(this.state.cfg.playerMoveSpeed) || 260) * 0.055;
    if (this.pLeft.dashCd > 0) this.pLeft.dashCd = Math.max(0, this.pLeft.dashCd - dt);
    if (this.pLeft.invuln > 0) this.pLeft.invuln = Math.max(0, this.pLeft.invuln - dt);
    if (this.pRight.invuln > 0) this.pRight.invuln = Math.max(0, this.pRight.invuln - dt);

    const moveAvatar = (av, useWASD, useArrows) => {
      let mx = 0, mz = 0;
      if (useWASD) {
        if (this.keys['KeyW']) mz -= 1;
        if (this.keys['KeyS']) mz += 1;
        if (this.keys['KeyA']) mx -= 1;
        if (this.keys['KeyD']) mx += 1;
      }
      if (useArrows) {
        if (this.keys['ArrowUp']) mz -= 1;
        if (this.keys['ArrowDown']) mz += 1;
        if (this.keys['ArrowLeft']) mx -= 1;
        if (this.keys['ArrowRight']) mx += 1;
      }
      if (mx || mz) {
        const len = Math.hypot(mx, mz);
        const fwd = new THREE.Vector3(-Math.sin(av.yaw), 0, -Math.cos(av.yaw));
        const right = new THREE.Vector3(Math.cos(av.yaw), 0, -Math.sin(av.yaw));
        av.pos.addScaledVector(fwd, (-mz / len) * moveSpd * dt);
        av.pos.addScaledVector(right, (mx / len) * moveSpd * dt);
      }
    };

    if (this.splitActive) {
      moveAvatar(this.pLeft, true, false);
      moveAvatar(this.pRight, false, true);
      // Constrain left x < -0.8, right x > 0.8
      this.pLeft.pos.x = clamp(this.pLeft.pos.x, -21, -0.8);
      this.pLeft.pos.z = clamp(this.pLeft.pos.z, -21, 21);
      this.pRight.pos.x = clamp(this.pRight.pos.x, 0.8, 21);
      this.pRight.pos.z = clamp(this.pRight.pos.z, -21, 21);
    } else {
      if (!this.bhCapture || this.bhCapture.isWeak) {
        moveAvatar(this.pLeft, true, true);
      }
      // Jump
      if (this.keys['Space'] && this.pLeft.pos.y <= 1.85) {
        this.pLeft.velY = 9.5;
      }
      this.pLeft.velY -= 24 * dt;
      this.pLeft.pos.y += this.pLeft.velY * dt;
      if (this.pLeft.pos.y < 1.8) { this.pLeft.pos.y = 1.8; this.pLeft.velY = 0; }

      const radial = Math.hypot(this.pLeft.pos.x, this.pLeft.pos.z);
      if (radial > this.arenaRadius - 1.2) {
        const scale = (this.arenaRadius - 1.2) / radial;
        this.pLeft.pos.x *= scale;
        this.pLeft.pos.z *= scale;
      }
    }

    this.camera.position.copy(this.pLeft.pos);
    this.camera.rotation.set(this.pLeft.pitch, this.pLeft.yaw, 0, 'YXZ');

    this.cameraRight.position.copy(this.pRight.pos);
    this.cameraRight.rotation.set(this.pRight.pitch, this.pRight.yaw, 0, 'YXZ');
  }

  isInCornerSafe3D(pos) {
    if (!this.cornerSafeActive) return false;
    return this.cornerZones.some((cz) => Math.hypot(pos.x - cz.position.x, pos.z - cz.position.z) <= 3.8);
  }

  damageAvatar3D(av, dmg, opts = {}) {
    if (av.invuln > 0 || this.isInCornerSafe3D(av.pos)) return 0;
    const dealt = this.state.damagePlayer(dmg, opts);
    av.invuln = opts.noInvuln ? 0 : 0.35;
    return dealt;
  }

  launchSkill3D(skillId) {
    sound.playSkillCast(skillId);
    const spdMult = this.state.getSpeedMultiplier();
    const qtyMult = this.state.getQuantityMultiplier();
    const durMult = Number(this.state.cfg.bossAttackDuration) || 1.0;
    const sizeMult = Number(this.state.cfg.bossProjectileSize) || 1.0;

    const names = {
      1: '스킬 1 : 블랙홀 소환',
      2: '스킬 2 : 은하수의 검',
      3: '스킬 3 : 공허의 검',
      4: '스킬 4 : 황혼의 검',
      5: '스킬 5 : 은하수 레이저',
      6: '스킬 6 : 휘어진 별',
      7: '스킬 7 : 별빛 화살',
      8: '스킬 8 : 혜성 충돌',
      9: '각성기 9 : 은하 절단',
      10: '궁극기 10 : 최후의 일격'
    };
    this.ui.setSkillBanner(names[skillId] || `스킬 ${skillId}`);

    switch (skillId) {
      case 1: {
        // Pull player to arena center (0, 1.8, 0), 1 dmg / 0.1s, P x3 escape
        this.pLeft.pos.set(0, 1.8, 0);
        const bh = this.createBlackHole3D(new THREE.Vector3(0, 2.2, 0), 2.4 * sizeMult, 14);
        this.bhCapture = { hole: bh, presses: 0, ticks: 0, tickTimer: 0, isWeak: false };
        this.ui.showBlackHolePrompt();
        this.activeSkill = { id: 1, elapsed: 0, duration: 5.5 * durMult };
        break;
      }
      case 2: {
        const count = Math.round(10 * qtyMult);
        this.activeSkill = {
          id: 2, elapsed: 0, duration: 5.0 * durMult,
          spawnInterval: (3.0 * durMult) / Math.max(4, count), spawnTimer: 0,
          spawned: 0, maxSpawns: count, hitCount: 0, hiddenActive: false, spdMult, sizeMult
        };
        break;
      }
      case 3: {
        const count = Math.round(10 * qtyMult);
        this.activeSkill = {
          id: 3, elapsed: 0, duration: 5.2 * durMult,
          spawnInterval: (3.0 * durMult) / Math.max(4, count), spawnTimer: 0,
          spawned: 0, maxSpawns: count, hitTriggered: false, outcomeTriggered: false, spdMult, sizeMult
        };
        break;
      }
      case 4: {
        const hpRatio = this.state.getBossHpRatio();
        const total = clamp(Math.round((20 + (1 - hpRatio) * 60) * qtyMult), 20, 100);
        const win = Math.max(1.8, 6.0 * durMult - 1.5);
        const times = [];
        for (let i = 0; i < total; i++) times.push(Math.pow(i / Math.max(1, total - 1), 0.65) * win);
        this.activeSkill = { id: 4, elapsed: 0, duration: win + 2.4, times, nextIdx: 0, sizeMult };
        break;
      }
      case 5: {
        const split3 = Math.random() < 0.5;
        const offsets = split3 ? [-0.42, 0, 0.42] : [0];
        offsets.forEach((off) => {
          const mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.95 * sizeMult, 0.95 * sizeMult, 52, 16, 1, true),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
          );
          const origin = this.bossGroup.position.clone();
          const target = this.pLeft.pos.clone();
          const dir = target.sub(origin).normalize();
          // Rotate horizontally by offset
          dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), off);
          mesh.position.copy(origin).addScaledVector(dir, 26);
          mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          this.scene.add(mesh);
          this.lasers.push({
            mesh, origin, dir, radius: 1.4 * sizeMult,
            sweepDir: off === 0 ? 1 : Math.sign(off),
            elapsed: 0, duration: 3.0 * durMult, tickTimer: 0
          });
        });
        this.ui.showToast(split3 ? '🌌 3D 은하수가 3갈래로 분열!' : '🌌 3D 은하수 레이저 발사!');
        this.activeSkill = { id: 5, elapsed: 0, duration: 3.2 * durMult };
        break;
      }
      case 6: {
        const hpRatio = this.state.getBossHpRatio();
        const total = clamp(Math.round((16 + (1 - hpRatio) * 55) * qtyMult), 3, 99);
        if (Math.random() < 0.10 && !this.state.inForm2 && this.state.shieldBroken) {
          this.state.bossHp = Math.min(this.state.bossMaxHp, this.state.bossHp + 20);
          this.ui.showToast('✨ 휘어진 별 공명! 보스 HP +20 회복!');
        }
        this.activeSkill = {
          id: 6, elapsed: 0, duration: 5.2 * durMult,
          spawnTimer: 0, spawned: 0, total,
          interval: (3.0 * durMult) / Math.max(3, total), spdMult, sizeMult
        };
        break;
      }
      case 7: {
        this.activeSkill = { id: 7, elapsed: 0, duration: 6.0 * durMult, hiddenActive: false, spdMult, sizeMult };
        this.spawn50Arrows3D(spdMult, sizeMult);
        break;
      }
      case 8: {
        const planet = assets.planets[Math.floor(Math.random() * assets.planets.length)];
        const tex = this.makeCanvasTexture(planet.canvas);
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(2.6, 24, 24),
          new THREE.MeshBasicMaterial({ map: tex })
        );
        const tx = randRange(-14, 14);
        const tz = randRange(-8, 16);
        mesh.position.set(tx, 26, tz - 10);
        this.scene.add(mesh);
        this.comets.push({ mesh, planet, tx, tz, progress: 0, speed: 1.15 * spdMult, impacted: false, fade: 1.0 });
        this.ui.showToast(`☄ [${planet.name}] 3D 혜성 충돌 경보!`);
        this.activeSkill = { id: 8, elapsed: 0, duration: 3.0 * durMult };
        break;
      }
      case 9: {
        this.splitActive = true;
        this.splitTimer = 10.0 * durMult;
        this.ui.showSplitOverlay(true);
        this.pLeft.pos.set(-8, 1.8, 12);
        this.pRight.pos.set(8, 1.8, 12);
        this.createBlackHole3D(new THREE.Vector3(0, 2.2, 0), 2.0, 2);
        // Center severance strike telegraph
        const tele = new THREE.Mesh(
          new THREE.PlaneGeometry(2.2, 46),
          new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
        );
        tele.rotation.x = -Math.PI / 2;
        tele.position.set(0, 0.15, 0);
        this.scene.add(tele);
        this.twilightTelegraphs.push({ mesh: tele, pos: new THREE.Vector3(0, 1.8, 0), dir: new THREE.Vector3(0, 0, 1), timer: 0, delay: 0.9, width: 2.2, isSeverance: true });
        this.activeSkill = { id: 9, elapsed: 0, duration: 10.2 * durMult, barrageTimer: 0, spdMult, sizeMult };
        break;
      }
      case 10: {
        this.cornerSafeActive = true;
        this.cornerBlinkTimer = 0;
        this.ui.showToast('⚡ 최후의 일격! 빛나는 초록 모서리 기둥으로 대피하세요!');
        this.activeSkill = { id: 10, elapsed: 0, duration: 6.0 * durMult, hpDropped: false, barrageTimer: 0, spdMult, sizeMult };
        break;
      }
    }
  }

  createBlackHole3D(pos, radius, pull) {
    const g = new THREE.Group();
    g.position.copy(pos);
    const core = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.45, 20, 20), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    const disk = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texCache.blackhole, transparent: true }));
    disk.scale.set(radius * 3.4, radius * 3.4, 1);
    g.add(core, disk);
    this.scene.add(g);
    const obj = { mesh: g, pos: pos.clone(), radius, pull };
    this.blackHoles.push(obj);
    return obj;
  }

  spawn50CurvedStars3D(origin) {
    const spd = 14 * this.state.getSpeedMultiplier();
    const groups = [
      { count: 20, yaw: Math.PI / 2, curve: -0.9 },
      { count: 10, yaw: 0, curve: 0 },
      { count: 20, yaw: -Math.PI / 2, curve: 0.9 }
    ];
    groups.forEach((gr) => {
      for (let i = 0; i < gr.count; i++) {
        const spread = ((i / Math.max(1, gr.count - 1)) - 0.5) * 1.1;
        const a = gr.yaw + spread;
        const mesh = createStarCrystalMesh(0x5ce1e6, 0.45);
        const offset = (i % 4) * 0.8;
        mesh.position.set(origin.x + Math.sin(a) * (1.5 + offset), 1.8, origin.z + Math.cos(a) * (1.5 + offset));
        this.scene.add(mesh);
        this.projectiles.push({
          kind: 'curved_star',
          mesh,
          vel: new THREE.Vector3(Math.sin(a) * spd, 0, Math.cos(a) * spd),
          curveRate: gr.curve,
          dmg: 8, grazeDmg: 0, radius: 0.75, age: 0, life: 4.5, noOverlapRadius: 1.5
        });
      }
    });
  }

  spawn50Arrows3D(spdMult, sizeMult) {
    const spd = 17 * spdMult;
    const base = this.bossGroup.position;
    // 20 left, 10 center homing 4s, 20 right
    for (let i = 0; i < 50; i++) {
      const isLeft = i < 20;
      const isCenter = i >= 20 && i < 30;
      const laneIdx = isLeft ? i : isCenter ? i - 20 : i - 30;
      const xOff = isLeft ? -16 + (laneIdx % 5) * 2.2 : isCenter ? -4.5 + laneIdx * 1.0 : 16 - (laneIdx % 5) * 2.2;
      const zOff = -Math.floor(laneIdx / 5) * 2.4;

      const mesh = createArrowMesh3D(isCenter ? 0xfacc15 : 0x5ce1e6);
      mesh.scale.setScalar(sizeMult);
      mesh.position.set(base.x + xOff, 1.9, base.z + zOff);
      this.scene.add(mesh);

      this.projectiles.push({
        kind: 'starlight_arrow',
        mesh,
        vel: new THREE.Vector3(isLeft ? -3 : isCenter ? 0 : 3, 0, spd),
        curveX: isLeft ? 7.5 * spdMult : isCenter ? 0 : -7.5 * spdMult,
        homingTime: isCenter ? 4.0 : 0,
        speedMag: spd * 0.9,
        dmg: 5, grazeDmg: 0, radius: 0.85 * sizeMult,
        age: 0, life: 5.5, fromSkill7: true, noOverlapRadius: 1.4
      });
    }
  }

  triggerHiddenSwordStorm3D(sk) {
    if (sk.hiddenActive) return;
    sk.hiddenActive = true;
    sk.duration = Math.max(sk.duration, sk.elapsed + 4.0);
    this.ui.showToast('⚡ 히든 스킬! 시계·반시계 20검 동시 회전 (1개 피격 시 종료)');
    const spd = 16 * this.state.getSpeedMultiplier();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      [-1, 1].forEach((dir) => {
        const mesh = createSculptedSword3D('milky');
        const dist = dir > 0 ? 18 : 21;
        mesh.position.set(Math.cos(a) * dist, 1.9, Math.sin(a) * dist);
        const tang = a + dir * (Math.PI / 2 + 0.35);
        this.scene.add(mesh);
        this.projectiles.push({
          kind: 'milky_sword', mesh,
          vel: new THREE.Vector3(Math.cos(tang) * spd, 0, Math.sin(tang) * spd),
          spinDir: dir * 1.2,
          dmg: 30, grazeDmg: 50, radius: 1.0, age: 0, life: 4.0, isHiddenSword: true
        });
      });
    }
  }

  updateActiveSkill3D(dt) {
    const sk = this.activeSkill;
    if (!sk) return;
    sk.elapsed += dt;

    if (sk.id === 2 || sk.id === 3) {
      sk.spawnTimer += dt;
      if (sk.spawned < sk.maxSpawns && sk.spawnTimer >= sk.spawnInterval) {
        sk.spawnTimer = 0;
        sk.spawned++;
        const kind = sk.id === 2 ? 'milky_sword' : 'void_sword';
        const mesh = createSculptedSword3D(sk.id === 2 ? 'milky' : 'void');
        mesh.scale.setScalar(sk.sizeMult);
        const ang = randRange(0, Math.PI * 2);
        const start = new THREE.Vector3(Math.cos(ang) * 24, randRange(1.5, 4.5), Math.sin(ang) * 24);
        const dir = this.pLeft.pos.clone().sub(start).normalize();
        mesh.position.copy(start);
        mesh.lookAt(start.clone().add(dir));
        this.scene.add(mesh);
        this.projectiles.push({
          kind, mesh,
          vel: dir.multiplyScalar((kind === 'void_sword' ? 23 : 20) * sk.spdMult),
          dmg: kind === 'void_sword' ? 25 : 30,
          grazeDmg: kind === 'void_sword' ? 0 : 50,
          radius: 0.95 * sk.sizeMult,
          age: 0, life: 4.5
        });
      }
      if (sk.id === 2 && !sk.hiddenActive && sk.spawned >= sk.maxSpawns && sk.elapsed >= sk.duration - 1.0) {
        if (sk.hitCount === 0 && Math.random() < 0.20) this.triggerHiddenSwordStorm3D(sk);
      }
      if (sk.id === 3 && !sk.hitTriggered && !sk.outcomeTriggered && sk.spawned >= sk.maxSpawns && sk.elapsed >= sk.duration - 1.5) {
        sk.outcomeTriggered = true;
        this.ui.showToast('🕳 공허의 검 회피! 모서리 블랙홀에서 별빛 화살 발사 (5% 즉사!)');
        [[-18, -18], [18, -18], [-18, 18], [18, 18]].forEach(([cx, cz]) => {
          const p = new THREE.Vector3(cx, 1.9, cz);
          this.createBlackHole3D(p, 1.4, 0);
          const dir = new THREE.Vector3(0, 1.8, 0).sub(p).normalize();
          const mesh = createArrowMesh3D(0xf43f5e);
          mesh.position.copy(p);
          mesh.lookAt(p.clone().add(dir));
          this.scene.add(mesh);
          this.projectiles.push({
            kind: 'void_corner_arrow', mesh, vel: dir.multiplyScalar(17 * sk.spdMult),
            dmg: 5, instantKillChance: 0.05, radius: 0.9, age: 0, life: 3.5
          });
        });
      }
    } else if (sk.id === 4) {
      while (sk.nextIdx < sk.times.length && sk.elapsed >= sk.times[sk.nextIdx]) {
        sk.nextIdx++;
        const deg = randRange(14, 45) * (Math.random() < 0.5 ? 1 : -1);
        const rad = (deg * Math.PI) / 180;
        const pos = new THREE.Vector3(randRange(-14, 14), 1.6, randRange(-14, 14));
        const tele = new THREE.Mesh(
          new THREE.PlaneGeometry(1.4 * sk.sizeMult, 36),
          new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
        );
        tele.rotation.x = -Math.PI / 2;
        tele.rotation.z = rad;
        tele.position.set(pos.x, 0.14, pos.z);
        this.scene.add(tele);
        this.twilightTelegraphs.push({
          mesh: tele, pos,
          dir: new THREE.Vector3(Math.sin(rad), 0, Math.cos(rad)),
          timer: 0, delay: 2.0, width: 1.5 * sk.sizeMult, isSeverance: false
        });
      }
    } else if (sk.id === 6) {
      sk.spawnTimer += dt;
      while (sk.spawned < sk.total && sk.spawnTimer >= sk.interval) {
        sk.spawnTimer -= sk.interval;
        sk.spawned++;
        const mesh = createStarCrystalMesh(0xa855f7, 0.45 * sk.sizeMult);
        mesh.position.set(randRange(-18, 18), 2.0, -20);
        const dir = this.pLeft.pos.clone().sub(mesh.position).normalize();
        this.scene.add(mesh);
        this.projectiles.push({
          kind: 'curved_star', mesh, vel: dir.multiplyScalar(14 * sk.spdMult),
          curveRate: randRange(-1.2, 1.2), homingSoft: true,
          dmg: Math.floor(randRange(1, 34)), grazeDmg: 0, radius: 0.85 * sk.sizeMult, age: 0, life: 4.5
        });
      }
    } else if (sk.id === 9) {
      this.splitTimer -= dt;
      sk.barrageTimer += dt;
      if (sk.barrageTimer >= 0.25) {
        sk.barrageTimer = 0;
        [-8, 8].forEach((laneX) => {
          const mesh = createStarCrystalMesh(0xe879f9, 0.45);
          mesh.position.set(laneX + randRange(-5, 5), 1.9, -20);
          this.scene.add(mesh);
          this.projectiles.push({
            kind: 'curved_star', mesh, vel: new THREE.Vector3(0, 0, 15 * sk.spdMult),
            curveRate: randRange(-0.5, 0.5), dmg: 12, grazeDmg: 0, radius: 0.85, age: 0, life: 3.5
          });
        });
      }
    } else if (sk.id === 10) {
      this.cornerBlinkTimer += dt;
      const blinkOn = Math.floor(this.cornerBlinkTimer / 0.15) % 2 === 0;
      this.cornerZones.forEach((cz) => {
        cz.material.opacity = sk.hpDropped ? 0.45 : (blinkOn ? 0.78 : 0.15);
      });
      if (!sk.hpDropped && sk.elapsed >= 0.35) {
        sk.hpDropped = true;
        this.state.setPlayerHpTo1();
      }
      if (sk.hpDropped) {
        sk.barrageTimer += dt;
        if (sk.barrageTimer >= 0.06) {
          sk.barrageTimer = 0;
          const a = randRange(0, Math.PI * 2);
          const mesh = createArrowMesh3D(0x34d399);
          mesh.position.set(0, 2.2, 0);
          const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
          mesh.lookAt(dir);
          this.scene.add(mesh);
          this.projectiles.push({
            kind: 'starlight_arrow', mesh, vel: dir.multiplyScalar(17 * sk.spdMult),
            dmg: 10, grazeDmg: 0, radius: 0.8, age: 0, life: 2.5
          });
        }
      }
    }

    if (sk.elapsed >= sk.duration && !this.bhCapture) {
      this.endActiveSkill3D();
    }
  }

  endActiveSkill3D() {
    this.activeSkill = null;
    this.splitActive = false;
    this.ui.hideSplitOverlay();
    this.cornerSafeActive = false;
    this.cornerZones.forEach((cz) => { cz.material.opacity = 0; });
    this.blackHoles.forEach((b) => this.scene.remove(b.mesh));
    this.blackHoles = [];
    this.lasers.forEach((l) => this.scene.remove(l.mesh));
    this.lasers = [];
    this.twilightTelegraphs.forEach((t) => this.scene.remove(t.mesh));
    this.twilightTelegraphs = [];
    this.state.onPatternFinished();
    this.skillCooldown = Math.max(0.45, 1.35 / Math.max(0.5, this.state.getSpeedMultiplier()));
    this.ui.setSkillBanner('다음 패턴 준비 중...');
  }

  updateBlackHoles3D(dt) {
    for (const bh of this.blackHoles) {
      bh.mesh.rotation.y += dt * 2.5;
      if (bh.pull > 0 && !this.splitActive) {
        const toHole = bh.pos.clone().sub(this.pLeft.pos);
        toHole.y = 0;
        if (toHole.length() > 0.3) {
          this.pLeft.pos.addScaledVector(toHole.normalize(), bh.pull * dt);
        }
      }
    }
    if (this.bhCapture) {
      const cap = this.bhCapture;
      cap.tickTimer += dt;
      if (cap.tickTimer >= 0.1) {
        cap.tickTimer -= 0.1;
        cap.ticks++;
        this.state.damagePlayer(cap.isWeak ? 0.1 : 1, { ignoreMult: true, noInvuln: true });
        this.ui.updateBlackHolePrompt(cap.presses, cap.ticks);
        if (cap.ticks >= 10) {
          const exp = cap.isWeak ? 5 : 50;
          this.state.damagePlayer(exp, { isCritical: true });
          this.pLeft.pos.set(randRange(-16, 16), 1.8, randRange(6, 18));
          this.removeBlackHole(cap.hole);
          this.bhCapture = null;
          this.ui.hideBlackHolePrompt();
        }
      }
    }
  }

  updateTwilight3D(dt) {
    for (let i = this.twilightTelegraphs.length - 1; i >= 0; i--) {
      const t = this.twilightTelegraphs[i];
      t.timer += dt;
      if (t.timer >= t.delay) {
        this.scene.remove(t.mesh);
        this.twilightTelegraphs.splice(i, 1);
        sound.playSkillCast(t.isSeverance ? 9 : 4);
        const sword = createSculptedSword3D('twilight');
        sword.scale.setScalar(2.4);
        sword.position.copy(t.pos);
        this.scene.add(sword);
        this.twilightSlashes.push({ mesh: sword, pos: t.pos, dir: t.dir, width: t.width, life: 0.25, isSeverance: t.isSeverance, checked: false });
      }
    }
    for (let i = this.twilightSlashes.length - 1; i >= 0; i--) {
      const s = this.twilightSlashes[i];
      s.life -= dt;
      s.mesh.rotation.y += dt * 16;
      if (!s.checked) {
        s.checked = true;
        const targets = this.splitActive ? [this.pLeft, this.pRight] : [this.pLeft];
        targets.forEach((av) => {
          const rel = av.pos.clone().sub(s.pos);
          rel.y = 0;
          const proj = rel.dot(s.dir);
          const perp = rel.sub(s.dir.clone().multiplyScalar(proj)).length();
          if (Math.abs(proj) < 20 && perp < s.width) {
            if (s.isSeverance) this.state.applyGalaxySeveranceHit();
            else this.damageAvatar3D(av, 18);
          }
        });
      }
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.twilightSlashes.splice(i, 1);
      }
    }
  }

  updateLasers3D(dt) {
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.elapsed += dt;
      l.tickTimer += dt;
      l.dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), l.sweepDir * 0.16 * dt);
      l.mesh.position.copy(l.origin).addScaledVector(l.dir, 26);
      l.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), l.dir);

      if (l.tickTimer >= 0.1) {
        l.tickTimer -= 0.1;
        const targets = this.splitActive ? [this.pLeft, this.pRight] : [this.pLeft];
        targets.forEach((av) => {
          if (this.isInCornerSafe3D(av.pos)) return;
          const rel = av.pos.clone().sub(l.origin);
          const proj = rel.dot(l.dir);
          if (proj > 0 && proj < 52) {
            const perp = rel.sub(l.dir.clone().multiplyScalar(proj)).length();
            if (perp <= l.radius + 0.6) {
              this.state.damagePlayer(1, { ignoreMult: true, noInvuln: true });
              if (Math.round(this.state.playerHp) === 70 && this.state.hp70BleedCooldown <= 0) {
                this.state.hp70BleedCooldown = 2.5;
                this.state.applyPlayerStarlightBleed(2.0);
                this.ui.showToast('⚡ HP 70 공명! 2초간 [별빛의 베임]!');
              }
            }
          }
        });
      }
      if (l.elapsed >= l.duration) {
        this.scene.remove(l.mesh);
        this.lasers.splice(i, 1);
      }
    }
  }

  updateComets3D(dt) {
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const c = this.comets[i];
      if (!c.impacted) {
        c.progress += c.speed * dt;
        c.mesh.position.y = 26 * (1 - c.progress) + 2.2;
        c.mesh.position.z = (c.tz - 10) + 10 * c.progress;
        c.mesh.rotation.y += dt * 3;
        if (c.progress >= 1) {
          c.impacted = true;
          sound.playSkillCast(8);
          this.state.applyPlayerStarlightBleed(2.0);
          this.damageAvatar3D(this.pLeft, 15);
          if (Math.random() < 0.30) {
            this.state.applyBossStarlightBleed(10.0);
          }
        }
      } else {
        c.fade -= dt * 1.6;
        c.mesh.scale.setScalar(Math.max(0.01, c.fade));
        if (c.fade <= 0) {
          this.scene.remove(c.mesh);
          this.comets.splice(i, 1);
        }
      }
    }
  }

  updateProjectiles3D(dt) {
    const targets = this.splitActive ? [this.pLeft, this.pRight] : [this.pLeft];
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt;
      pr.life -= dt;
      if (pr.life <= 0) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.kind === 'curved_star') {
        const ang = Math.atan2(pr.vel.x, pr.vel.z) + (pr.curveRate || 0) * dt;
        const spd = Math.hypot(pr.vel.x, pr.vel.z);
        pr.vel.x = Math.sin(ang) * spd;
        pr.vel.z = Math.cos(ang) * spd;
        pr.mesh.rotation.y += dt * 6;
      } else if (pr.kind === 'starlight_arrow') {
        if (pr.homingTime > 0 && pr.age <= pr.homingTime) {
          const desired = this.pLeft.pos.clone().sub(pr.mesh.position).normalize().multiplyScalar(pr.speedMag);
          pr.vel.lerp(desired, 2.5 * dt);
        } else if (pr.curveX) {
          pr.vel.x += pr.curveX * dt;
        }
        pr.mesh.lookAt(pr.mesh.position.clone().add(pr.vel));
      } else if (pr.spinDir) {
        const ang = Math.atan2(pr.vel.z, pr.vel.x) + pr.spinDir * dt;
        const spd = Math.hypot(pr.vel.x, pr.vel.z);
        pr.vel.x = Math.cos(ang) * spd;
        pr.vel.z = Math.sin(ang) * spd;
        pr.mesh.lookAt(pr.mesh.position.clone().add(pr.vel));
      }

      // Void sword 0.2s purple trail sphere
      if (pr.kind === 'void_sword') {
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 6, 6),
          new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.7 })
        );
        dot.position.copy(pr.mesh.position);
        this.scene.add(dot);
        this.voidTrails.push({ mesh: dot, t: 0.2 });
      }

      pr.mesh.position.addScaledVector(pr.vel, dt);

      let consumed = false;
      for (const av of targets) {
        if (this.isInCornerSafe3D(av.pos)) continue;
        const d = pr.mesh.position.distanceTo(av.pos);
        if (d <= pr.radius + 0.65) {
          if (pr.kind === 'milky_sword') {
            if (this.activeSkill?.id === 2) this.activeSkill.hitCount++;
            this.damageAvatar3D(av, 30);
            if (pr.isHiddenSword) {
              this.ui.showToast('⚔ 히든 검 피격! 스킬 즉시 종료!');
              this.endActiveSkill3D();
              return;
            }
          } else if (pr.kind === 'void_sword') {
            if (this.activeSkill?.id === 3) this.activeSkill.hitTriggered = true;
            this.damageAvatar3D(av, 25);
            [[-18, -18], [18, -18], [-18, 18], [18, 18]].forEach(([cx, cz]) => {
              this.createBlackHole3D(new THREE.Vector3(cx, 1.8, cz), 1.5, 1.8);
            });
          } else if (pr.kind === 'void_corner_arrow') {
            if (Math.random() < (pr.instantKillChance || 0.05)) {
              this.createBlackHole3D(av.pos.clone(), 4.2, 0);
              this.ui.showToast('💀 5% 공허의 화살 즉사!!');
              this.state.instantKillPlayer();
              return;
            }
            this.damageAvatar3D(av, 5);
          } else if (pr.fromSkill7) {
            this.damageAvatar3D(av, 5);
            if (Math.random() < 0.05) {
              this.state.setPlayerHpTo1();
              this.ui.showToast('⚡ 5% 별빛 화살! HP 1 + 은하수의 검 히든 스킬 발동!');
              if (this.activeSkill) this.triggerHiddenSwordStorm3D(this.activeSkill);
            }
          } else {
            this.damageAvatar3D(av, pr.dmg || 10);
          }
          consumed = true;
          break;
        } else if (pr.grazeDmg > 0 && !pr.grazed && d <= pr.radius + 2.2) {
          pr.grazed = true;
          if (this.activeSkill?.id === 2) this.activeSkill.hitCount++;
          this.damageAvatar3D(av, pr.grazeDmg, { isCritical: true });
          this.ui.showToast('💥 GRAZE CRITICAL! -50!');
        }
      }

      if (consumed) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Update 0.2s purple void trails
    for (let i = this.voidTrails.length - 1; i >= 0; i--) {
      const vt = this.voidTrails[i];
      vt.t -= dt;
      vt.mesh.material.opacity = clamp(vt.t / 0.2, 0, 1) * 0.7;
      if (vt.t <= 0) {
        this.scene.remove(vt.mesh);
        this.voidTrails.splice(i, 1);
      }
    }
  }

  render() {
    if (!this.renderer) return;
    const w = this.container.clientWidth || 960;
    const h = this.container.clientHeight || 540;

    if (this.splitActive) {
      const half = Math.floor(w / 2);
      this.camera.aspect = half / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setViewport(0, 0, half, h);
      this.renderer.setScissor(0, 0, half, h);
      this.renderer.render(this.scene, this.camera);

      this.cameraRight.aspect = (w - half) / h;
      this.cameraRight.updateProjectionMatrix();
      this.renderer.setViewport(half, 0, w - half, h);
      this.renderer.setScissor(half, 0, w - half, h);
      this.renderer.render(this.scene, this.cameraRight);
    } else {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.setScissor(0, 0, w, h);
      this.renderer.render(this.scene, this.camera);
    }
  }
}
