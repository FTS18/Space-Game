import * as THREE from './vendor/three.module.js';

export function createPlayerCarMesh(bodyColor, accentColor) {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
        color: bodyColor,
        metalness: 0.65,
        roughness: 0.22
    });
    const darkMat = new THREE.MeshStandardMaterial({
        color: 0x12101a,
        metalness: 0.35,
        roughness: 0.5
    });
    const glassMat = new THREE.MeshStandardMaterial({
        color: 0x091a32,
        metalness: 0.92,
        roughness: 0.08
    });
    const accentMat = new THREE.MeshStandardMaterial({
        color: accentColor,
        emissive: accentColor,
        emissiveIntensity: 0.9,
        roughness: 0.2
    });
    const tailMat = new THREE.MeshStandardMaterial({
        color: 0xff0146,
        emissive: 0xff0146,
        emissiveIntensity: 0.8
    });
    const headMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xe6fbff,
        emissiveIntensity: 1.2
    });

    // Main lower deck + sloped front nose wedge
    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.44, 3.3), bodyMat);
    mainBody.position.set(0, 0.52, -0.35);
    group.add(mainBody);

    const noseHood = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.3, 1.35), bodyMat);
    noseHood.position.set(0, 0.47, 1.68);
    noseHood.rotation.x = 0.14;
    group.add(noseHood);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.55), darkMat);
    splitter.position.set(0, 0.28, 2.22);
    group.add(splitter);

    // Aerodynamic sloped canopy
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.38, 1.15), glassMat);
    windshield.position.set(0, 0.86, 0.42);
    windshield.rotation.x = 0.34;
    group.add(windshield);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.42, 1.35), glassMat);
    cabin.position.set(0, 0.96, -0.25);
    group.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 1.05), bodyMat);
    roof.position.set(0, 1.18, -0.35);
    group.add(roof);

    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.28, 0.95), darkMat);
    rearDeck.position.set(0, 0.84, -1.25);
    rearDeck.rotation.x = -0.22;
    group.add(rearDeck);

    // Neon side skirts & fender trim
    for (const side of [-1, 1]) {
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 3.8), accentMat);
        skirt.position.set(side * 1.06, 0.3, 0.05);
        group.add(skirt);
    }

    // Rear GT wing
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.09, 0.42), darkMat);
    wing.position.set(0, 1.18, -1.96);
    group.add(wing);

    const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.05, 0.12), accentMat);
    wingEdge.position.set(0, 1.22, -2.14);
    group.add(wingEdge);

    for (const side of [-0.66, 0.66]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.16), darkMat);
        strut.position.set(side, 0.95, -1.92);
        group.add(strut);
    }

    // Headlights, beam cones & twin tail bars
    const beamMat = new THREE.MeshBasicMaterial({
        color: 0xcdf6ff,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    const beamGeo = new THREE.ConeGeometry(1.75, 11, 10, 1, true);
    beamGeo.rotateX(-Math.PI / 2);

    for (const side of [-0.7, 0.7]) {
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.08), headMat);
        head.position.set(side, 0.46, 2.34);
        group.add(head);

        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.set(side, 0.32, 7.6);
        group.add(beam);

        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.08), tailMat);
        tail.position.set(side, 0.64, -2.02);
        group.add(tail);
    }

    // Exhaust pipes + Nitro flame cones
    const flameMat = new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.92
    });
    const flames = [];
    for (const side of [-0.46, 0.46]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.25, 8), darkMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(side, 0.38, -2.05);
        group.add(pipe);

        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.19, 1.35, 8), flameMat);
        cone.rotation.x = -Math.PI / 2;
        cone.position.set(side, 0.38, -2.75);
        cone.visible = false;
        group.add(cone);
        flames.push(cone);
    }

    // 4 Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.34, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.36, 10);
    rimGeo.rotateZ(Math.PI / 2);

    const wheelAnchors = [];
    const wheelOffsets = [
        [-1.02, 0.38, 1.38],
        [1.02, 0.38, 1.38],
        [-1.02, 0.38, -1.35],
        [1.02, 0.38, -1.35]
    ];
    wheelOffsets.forEach(([wx, wy, wz]) => {
        const pivot = new THREE.Group();
        pivot.position.set(wx, wy, wz);
        pivot.add(new THREE.Mesh(wheelGeo, darkMat), new THREE.Mesh(rimGeo, accentMat));
        group.add(pivot);
        wheelAnchors.push(pivot);
    });

    const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.55, 4.9),
        new THREE.MeshBasicMaterial({ color: 0x030208, transparent: true, opacity: 0.7 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    group.add(shadow);

    return { group, wheels: wheelAnchors, flames, tailMat };
}

export function createRivalCarMesh(colorHex, accentHex, isOncoming = false) {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        metalness: 0.5,
        roughness: 0.32
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x151220, roughness: 0.55 });
    const glowMat = new THREE.MeshStandardMaterial({
        color: isOncoming ? 0xffeb99 : accentHex,
        emissive: isOncoming ? 0xffcc44 : accentHex,
        emissiveIntensity: isOncoming ? 1.4 : 0.9
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.52, 4.1), bodyMat);
    chassis.position.y = 0.5;
    group.add(chassis);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.42, 1.95), darkMat);
    cabin.position.set(0, 0.92, -0.1);
    group.add(cabin);

    // Light bar faces player camera (-Z for forward cars, or front headlights for oncoming cars rotated Math.PI)
    const lightZ = isOncoming ? 2.06 : -2.06;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.15, 0.08), glowMat);
    strip.position.set(0, 0.58, lightZ);
    group.add(strip);

    const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.3, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [[-0.98, 1.3], [0.98, 1.3], [-0.98, -1.3], [0.98, -1.3]]) {
        const w = new THREE.Mesh(wheelGeo, darkMat);
        w.position.set(wx, 0.35, wz);
        group.add(w);
    }

    return group;
}
