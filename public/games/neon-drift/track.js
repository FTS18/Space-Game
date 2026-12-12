import * as THREE from './vendor/three.module.js';
import { ROAD_HALF_WIDTH, SHOULDER_WIDTH } from './constants.js';

const STEP_Z = 4.0;
const SEGMENT_COUNT = 96;
const PROP_COUNT = 18;
const SKY_TOWER_COUNT = 18;

export function getRoadCenterX(z, cfg) {
    const ramp = Math.min(1, Math.max(0, z / 75));
    return ramp * (
        Math.sin(z * cfg.curveFreqA) * cfg.curveAmpA +
        Math.sin(z * cfg.curveFreqB + 1.2) * cfg.curveAmpB
    );
}

export function getRoadElevationY(z, cfg) {
    const ramp = Math.min(1, Math.max(0, z / 75));
    return ramp * (Math.sin(z * cfg.hillFreq) * cfg.hillAmp);
}

export function getRoadYaw(z, cfg) {
    const dx = getRoadCenterX(z + 2.0, cfg) - getRoadCenterX(z - 2.0, cfg);
    return Math.atan2(dx, 4.0);
}

export function getRoadPitch(z, cfg) {
    const dy = getRoadElevationY(z + 2.0, cfg) - getRoadElevationY(z - 2.0, cfg);
    return Math.atan2(dy, 4.0);
}

function createAsphaltTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');

    g.fillStyle = '#141120';
    g.fillRect(0, 0, 256, 256);

    // Fine asphalt speckle for real speed feedback
    for (let i = 0; i < 1600; i++) {
        const shade = 14 + Math.floor(Math.random() * 24);
        g.fillStyle = `rgb(${shade}, ${shade - 2}, ${shade + 10})`;
        g.fillRect(Math.random() * 256, Math.random() * 256, 2, 3);
    }

    // Center divider (double amber) & outer highway lane dashes (4 lanes total)
    g.fillStyle = 'rgba(223, 192, 111, 0.88)';
    g.fillRect(123, 0, 3, 256);
    g.fillRect(130, 0, 3, 256);

    g.fillStyle = 'rgba(220, 226, 248, 0.6)';
    for (let y = 0; y < 256; y += 64) {
        g.fillRect(63, y + 8, 4, 34);
        g.fillRect(189, y + 8, 4, 34);
    }

    // Crisp outer edge lines
    g.fillStyle = 'rgba(255, 255, 255, 0.45)';
    g.fillRect(4, 0, 4, 256);
    g.fillRect(248, 0, 4, 256);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
}

function createHorizonGridTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#070412';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(130, 62, 220, 0.35)';
    g.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(42, 42);
    return tex;
}

function createCheckerTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 32;
    const g = c.getContext('2d');
    for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 8; x++) {
            g.fillStyle = (x + y) % 2 === 0 ? '#dfc06f' : '#0e0c15';
            g.fillRect(x * 16, y * 16, 16, 16);
        }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    return tex;
}

function createSkylineTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#0e0b1a';
    g.fillRect(0, 0, 64, 128);
    for (let y = 8; y < 120; y += 10) {
        for (let x = 6; x < 58; x += 10) {
            if (Math.random() > 0.45) {
                g.fillStyle = Math.random() > 0.3 ? 'rgba(0, 204, 255, 0.5)' : 'rgba(223, 192, 111, 0.55)';
                g.fillRect(x, y, 5, 6);
            }
        }
    }
    return new THREE.CanvasTexture(c);
}

function buildQuadStripGeometry(segments, hasUvs = false) {
    const vertCount = (segments + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = hasUvs ? new Float32Array(vertCount * 2) : null;
    const indices = [];

    for (let i = 0; i < segments; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (uvs) geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
}

export function createTrackManager(scene) {
    const trackGroup = new THREE.Group();
    scene.add(trackGroup);

    // 1. Textured 4-Lane Asphalt + Neon Curbs + Continuous Guardrails
    const roadGeo = buildQuadStripGeometry(SEGMENT_COUNT, true);
    const asphaltTex = createAsphaltTexture();
    const roadMat = new THREE.MeshBasicMaterial({ map: asphaltTex, side: THREE.DoubleSide });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.frustumCulled = false;
    trackGroup.add(roadMesh);

    const curbGeo = buildQuadStripGeometry(SEGMENT_COUNT, false);
    const curbMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.frustumCulled = false;
    trackGroup.add(curbMesh);

    const railGeoL = buildQuadStripGeometry(SEGMENT_COUNT, false);
    const railGeoR = buildQuadStripGeometry(SEGMENT_COUNT, false);
    const railMat = new THREE.MeshBasicMaterial({ color: 0x00ffcc, side: THREE.DoubleSide });
    const railL = new THREE.Mesh(railGeoL, railMat);
    const railR = new THREE.Mesh(railGeoR, railMat);
    railL.frustumCulled = false;
    railR.frustumCulled = false;
    trackGroup.add(railL, railR);

    // 2. Horizon Neon Grid Ground + Sunset Sun + Stars
    const gridTex = createHorizonGridTexture();
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(1400, 1400),
        new THREE.MeshBasicMaterial({ map: gridTex })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -11;
    trackGroup.add(ground);

    const sunMat = new THREE.MeshBasicMaterial({ color: 0xff5533, fog: false, side: THREE.DoubleSide });
    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(42, 32), sunMat);
    sunDisc.rotation.y = Math.PI;
    trackGroup.add(sunDisc);

    const starCount = 260;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
        starPositions[i * 3] = (Math.random() - 0.5) * 650;
        starPositions[i * 3 + 1] = 28 + Math.random() * 140;
        starPositions[i * 3 + 2] = 150 + Math.random() * 240;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starField = new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: 0xefeaff, size: 1.4, fog: false })
    );
    trackGroup.add(starField);

    // 3. Roadside Neon Arches
    const pillarGeo = new THREE.BoxGeometry(0.45, 7.6, 0.45);
    const archTopGeo = new THREE.BoxGeometry((ROAD_HALF_WIDTH + SHOULDER_WIDTH) * 2 + 1.2, 0.32, 0.45);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1a1628, roughness: 0.6 });
    const neonTrimMat = new THREE.MeshBasicMaterial({ color: 0x00ffcc });

    const arches = [];
    for (let i = 0; i < PROP_COUNT; i++) {
        const g = new THREE.Group();
        const leftP = new THREE.Mesh(pillarGeo, pillarMat);
        leftP.position.set(-(ROAD_HALF_WIDTH + SHOULDER_WIDTH + 0.4), 3.7, 0);
        const rightP = new THREE.Mesh(pillarGeo, pillarMat);
        rightP.position.set(ROAD_HALF_WIDTH + SHOULDER_WIDTH + 0.4, 3.7, 0);
        const bar = new THREE.Mesh(archTopGeo, neonTrimMat);
        bar.position.set(0, 7.5, 0);
        g.add(leftP, rightP, bar);
        trackGroup.add(g);
        arches.push(g);
    }

    // 4. Illuminated Skyline Towers
    const skyTex = createSkylineTexture();
    const towerGeo = new THREE.BoxGeometry(10, 34, 10);
    const towerMat = new THREE.MeshBasicMaterial({ map: skyTex });
    const towers = [];
    for (let i = 0; i < SKY_TOWER_COUNT; i++) {
        const mesh = new THREE.Mesh(towerGeo, towerMat);
        const hScale = 0.7 + ((i * 37) % 10) * 0.14;
        mesh.scale.set(1 + (i % 3) * 0.45, hScale, 1);
        trackGroup.add(mesh);
        towers.push({ mesh, side: i % 2 === 0 ? -1 : 1, dist: 26 + (i % 4) * 14 });
    }

    // 5. Checkered Sector Finish Gate
    const gateGroup = new THREE.Group();
    const gatePoleMat = new THREE.MeshBasicMaterial({ color: 0xdfc06f });
    const checkerMat = new THREE.MeshBasicMaterial({ map: createCheckerTexture() });
    const gateLeft = new THREE.Mesh(new THREE.BoxGeometry(0.95, 10.5, 0.95), gatePoleMat);
    gateLeft.position.set(-(ROAD_HALF_WIDTH + 0.9), 5.2, 0);
    const gateRight = new THREE.Mesh(new THREE.BoxGeometry(0.95, 10.5, 0.95), gatePoleMat);
    gateRight.position.set(ROAD_HALF_WIDTH + 0.9, 5.2, 0);
    const gateBanner = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 2.8, 2.1, 0.8), checkerMat);
    gateBanner.position.set(0, 9.8, 0);
    gateGroup.add(gateLeft, gateRight, gateBanner);
    trackGroup.add(gateGroup);

    const cTrimNeon = new THREE.Color(0x00ffcc);
    const cTrimAlt = new THREE.Color(0x1b172b);

    function updateThemeColors(cfg) {
        cTrimNeon.setHex(cfg.neonHex);
        neonTrimMat.color.setHex(cfg.neonHex);
        railMat.color.setHex(cfg.neonHex);
        sunMat.color.setHex(cfg.trimHex);
    }

    function update(playerZ, cfg) {
        const baseZ = Math.floor(playerZ / STEP_Z) * STEP_Z - 20;

        const rPos = roadGeo.attributes.position;
        const rUv = roadGeo.attributes.uv;
        const cPos = curbGeo.attributes.position;
        const cCol = curbGeo.attributes.color;
        const rlPos = railGeoL.attributes.position;
        const rrPos = railGeoR.attributes.position;
        const railX = ROAD_HALF_WIDTH + SHOULDER_WIDTH + 0.15;

        for (let i = 0; i <= SEGMENT_COUNT; i++) {
            const z = baseZ + i * STEP_Z;
            const cx = getRoadCenterX(z, cfg);
            const cy = getRoadElevationY(z, cfg);
            const bandIdx = Math.floor(z / (STEP_Z * 2));
            const isAlt = ((bandIdx % 2) + 2) % 2 === 0;

            const vIdx = i * 2;
            const curbColor = isAlt ? cTrimNeon : cTrimAlt;
            const uvV = z * 0.065;

            rPos.setXYZ(vIdx, cx - ROAD_HALF_WIDTH, cy, z);
            rPos.setXYZ(vIdx + 1, cx + ROAD_HALF_WIDTH, cy, z);
            rUv.setXY(vIdx, 0, uvV);
            rUv.setXY(vIdx + 1, 1, uvV);

            cPos.setXYZ(vIdx, cx - (ROAD_HALF_WIDTH + SHOULDER_WIDTH), cy - 0.04, z);
            cPos.setXYZ(vIdx + 1, cx + (ROAD_HALF_WIDTH + SHOULDER_WIDTH), cy - 0.04, z);
            cCol.setXYZ(vIdx, curbColor.r, curbColor.g, curbColor.b);
            cCol.setXYZ(vIdx + 1, curbColor.r, curbColor.g, curbColor.b);

            rlPos.setXYZ(vIdx, cx + railX, cy + 0.1, z);
            rlPos.setXYZ(vIdx + 1, cx + railX, cy + 0.72, z);
            rrPos.setXYZ(vIdx, cx - railX, cy + 0.1, z);
            rrPos.setXYZ(vIdx + 1, cx - railX, cy + 0.72, z);
        }

        rPos.needsUpdate = true;
        rUv.needsUpdate = true;
        cPos.needsUpdate = true;
        cCol.needsUpdate = true;
        rlPos.needsUpdate = true;
        rrPos.needsUpdate = true;

        const currCx = getRoadCenterX(playerZ, cfg);
        ground.position.set(currCx, -11, playerZ + 120);
        gridTex.offset.y = -playerZ * 0.04;

        sunDisc.position.set(currCx * 0.4, 28, playerZ + 330);
        starField.position.set(currCx * 0.25, 0, playerZ);

        const archSpacing = 28;
        const firstArchZ = Math.floor((playerZ - 12) / archSpacing) * archSpacing;
        for (let i = 0; i < arches.length; i++) {
            const az = firstArchZ + i * archSpacing;
            arches[i].position.set(getRoadCenterX(az, cfg), getRoadElevationY(az, cfg), az);
            arches[i].rotation.y = getRoadYaw(az, cfg);
        }

        const towerSpacing = 32;
        const firstTowerZ = Math.floor((playerZ - 20) / towerSpacing) * towerSpacing;
        for (let i = 0; i < towers.length; i++) {
            const tw = towers[i];
            const tz = firstTowerZ + i * towerSpacing;
            tw.mesh.position.set(getRoadCenterX(tz, cfg) + tw.side * tw.dist, getRoadElevationY(tz, cfg) + 4, tz);
        }

        const gz = cfg.length;
        gateGroup.visible = gz - playerZ < 360 && gz - playerZ > -40;
        if (gateGroup.visible) {
            gateGroup.position.set(getRoadCenterX(gz, cfg), getRoadElevationY(gz, cfg), gz);
            gateGroup.rotation.y = getRoadYaw(gz, cfg);
        }
    }

    return { update, updateThemeColors };
}
