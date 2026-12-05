import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Muxer, ArrayBufferTarget } from "/webm-muxer/build/webm-muxer.mjs";

const thumbnailMode = new URLSearchParams(location.search).has("thumbnail");
const width = thumbnailMode ? 512 : 768,
	height = thumbnailMode ? 512 : 432;
// Short constructors used in the motion equations: vector and quaternion.
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const Q = () => new T.Quaternion();
const axisY = V(0, 1, 0),
	axisX = V(1, 0, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);
const renderer = new T.WebGLRenderer({
	antialias: true,
	preserveDrawingBuffer: true,
	alpha: thumbnailMode,
});
renderer.setSize(width, height);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
document.body.append(renderer.domElement);
const scene = new T.Scene();
scene.background = thumbnailMode ? null : new T.Color("#e9efed");
scene.add(new T.HemisphereLight(0xf6fafb, 0x81938c, 1.9));
const key = new T.DirectionalLight(0xfff5e5, 2.6);
key.position.set(-3, 7, 3);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, {
	left: -2.6,
	right: 2.6,
	top: 2.6,
	bottom: -2.6,
	near: 0.2,
	far: 12,
});
key.shadow.normalBias = 0.025;
key.shadow.bias = -0.0002;
scene.add(key);
const fill = new T.DirectionalLight(0xc5e5ff, 1.3);
fill.position.set(4, 3, -4);
scene.add(fill);
const floor = new T.Mesh(
	new T.PlaneGeometry(200, 200),
	new T.MeshStandardMaterial({ color: "#e4eae7", roughness: 1 }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
floor.visible = !thumbnailMode;
scene.add(floor);
const camera = new T.OrthographicCamera(-2, 2, 1.125, -1.125, 0.1, 30);
const holder = new T.Group();
scene.add(holder);
const equipment = new T.Group();
scene.add(equipment);
const gltf = await new GLTFLoader().loadAsync("/human.glb");
const model = gltf.scene;
const optimizeGeometry =
	new URLSearchParams(location.search).get("mesh") === "optimized";
let simplifier;
if (optimizeGeometry) {
	const { MeshoptSimplifier } = await import(
		"/meshoptimizer/meshopt_simplifier.module.js"
	);
	await MeshoptSimplifier.ready;
	if (!MeshoptSimplifier.supported) throw Error("Meshoptimizer is unavailable");
	simplifier = MeshoptSimplifier;
}
function optimizeSkinGeometry(geometry) {
	const index = geometry.index,
		position = geometry.attributes.position;
	const normal = geometry.attributes.normal,
		color = geometry.attributes.color;
	const joints = geometry.attributes.skinIndex,
		weights = geometry.attributes.skinWeight;
	const stride = 14,
		attributes = new Float32Array(position.count * stride);
	for (let i = 0; i < position.count; i++) {
		const offset = i * stride;
		attributes.set(
			[
				normal.getX(i),
				normal.getY(i),
				normal.getZ(i),
				color.getX(i),
				color.getY(i),
				color.getZ(i),
				joints.getX(i),
				joints.getY(i),
				joints.getZ(i),
				joints.getW(i),
				weights.getX(i),
				weights.getY(i),
				weights.getZ(i),
				weights.getW(i),
			],
			offset,
		);
	}
	const [indices, error] = simplifier.simplifyWithAttributes(
		Uint32Array.from(index.array),
		Float32Array.from(position.array),
		3,
		attributes,
		stride,
		[
			0.3, 0.3, 0.3, 0.2, 0.2, 0.2, 0.025, 0.025, 0.025, 0.025, 0.35, 0.35,
			0.35, 0.35,
		],
		null,
		84000,
		0.003,
	);
	console.info(
		"Render mesh",
		index.count / 3,
		"->",
		indices.length / 3,
		"triangles, error",
		error,
	);
	geometry.setIndex(new T.BufferAttribute(indices, 1));
}

holder.add(model);
holder.updateMatrixWorld(true);
const bones = new Map(),
	rest = new Map();
const coloredMeshes = [];
const skin = new T.Color("#bd9279"),
	shirt = new T.Color(thumbnailMode ? "#259e91" : "#0f6d65"),
	shorts = new T.Color(thumbnailMode ? "#627b83" : "#283a40"),
	shoes = new T.Color(thumbnailMode ? "#61757b" : "#26343a");
model.traverse((o) => {
	if (o.isBone) {
		bones.set(o.name, o);
		rest.set(o.name, {
			p: o.position.clone(),
			q: o.quaternion.clone(),
			worldQ: o.getWorldQuaternion(Q()),
			worldP: o.getWorldPosition(V()),
		});
	}
	if (o.isSkinnedMesh) {
		const pos = o.geometry.attributes.position;
		const colors = new Float32Array(pos.count * 3);
		for (let i = 0; i < pos.count; i++) {
			const x = Math.abs(pos.getX(i)),
				y = pos.getY(i);
			// Original body-region colors: fitted athletic shirt, compression shorts and shoes.
			const c =
				y < 0.13
					? shoes
					: y < 0.99 && y > 0.65 && x < 0.27
						? shorts
						: y >= 0.99 && y < 1.43 && x < 0.29
							? shirt
							: skin;
			colors.set([c.r, c.g, c.b], i * 3);
		}
		o.geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
		coloredMeshes.push({ geometry: o.geometry, colors: colors.slice() });
		if (simplifier) optimizeSkinGeometry(o.geometry);
		o.material = new T.MeshStandardMaterial({
			vertexColors: true,
			roughness: 0.77,
			metalness: 0,
		});
		o.castShadow = true;
		o.receiveShadow = true;
		o.frustumCulled = false;
	}
});
const mat = (color, roughness = 0.65, metalness = 0) =>
	new T.MeshStandardMaterial({
		color: thumbnailMode
			? new T.Color(color).lerp(new T.Color("#a3c0bf"), 0.24)
			: color,
		roughness,
		metalness,
	});
const dark = mat("#263e42"),
	rubber = mat("#263135", 0.86),
	steel = mat("#809598", 0.37, 0.65),
	teal = mat("#19796e"),
	pad = mat("#36474a", 0.85);
function box(group, size, position, material) {
	const m = new T.Mesh(new T.BoxGeometry(...size), material);
	m.position.set(...position);
	m.castShadow = true;
	m.receiveShadow = true;
	group.add(m);
	return m;
}
function rod(group, a, b, r, material, radial = 24) {
	const d = b.clone().sub(a),
		m = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), radial), material);
	m.quaternion.setFromUnitVectors(axisY, d.clone().normalize());
	m.position.copy(a).add(b).multiplyScalar(0.5);
	m.castShadow = true;
	m.receiveShadow = true;
	group.add(m);
	return m;
}
function dumbbell() {
	const g = new T.Group();
	rod(g, V(-0.13, 0, 0), V(0.13, 0, 0), 0.019, steel);
	for (const s of [-1, 1]) {
		rod(g, V(s * 0.065, 0, 0), V(s * 0.145, 0, 0), 0.063, rubber, 6);
		rod(g, V(s * 0.144, 0, 0), V(s * 0.151, 0, 0), 0.024, steel);
	}
	equipment.add(g);
	return g;
}
let weights = [],
	beltLines = [];
function bench() {
	box(equipment, [0.34, 0.085, 1.1], [0, 0.4475, -1.17], pad);
	box(equipment, [0.08, 0.39, 0.09], [0, 0.245, -1.55], steel);
	box(equipment, [0.08, 0.39, 0.09], [0, 0.245, -0.72], steel);
	box(equipment, [0.64, 0.07, 0.12], [0, 0.035, -1.55], dark);
	box(equipment, [0.64, 0.07, 0.12], [0, 0.035, -0.72], dark);
	box(equipment, [0.08, 0.08, 0.83], [0, 0.22, -1.135], steel);
	weights = [dumbbell(), dumbbell()];
}
function treadmill() {
	box(equipment, [0.78, 0.13, 2.02], [0, 0.065, 0], dark);
	box(equipment, [0.58, 0.015, 1.85], [0, 0.138, 0], rubber);
	for (const s of [-1, 1]) {
		box(equipment, [0.085, 0.038, 1.95], [s * 0.345, 0.132, 0], steel);
		rod(
			equipment,
			V(s * 0.36, 0.15, 0.77),
			V(s * 0.36, 1.02, 0.83),
			0.035,
			steel,
		);
		rod(
			equipment,
			V(s * 0.36, 1.02, 0.83),
			V(s * 0.36, 0.94, 0.36),
			0.025,
			rubber,
		);
	}
	box(equipment, [0.67, 0.16, 0.22], [0, 1.03, 0.85], dark);
	const display = box(equipment, [0.35, 0.025, 0.13], [0, 1.117, 0.85], teal);
	display.rotation.x = 0.1;
	beltLines = Array.from({ length: 12 }, (_, i) =>
		box(
			equipment,
			[0.57, 0.002, 0.008],
			[0, 0.147, -0.9 + i * 0.15],
			mat("#343f42"),
		),
	);
}
function outfitFor(ordinal) {
	for (const { geometry, colors } of coloredMeshes) {
		const color = geometry.attributes.color;
		color.array.set(colors);
		if (ordinal === 297 || ordinal === 298) {
			const pos = geometry.attributes.position;
			for (let i = 0; i < pos.count; i++) {
				const x = Math.abs(pos.getX(i)),
					y = pos.getY(i);
				const c = y > 0.65 && y < 0.99 && x < 0.27 ? shorts : skin;
				color.setXYZ(i, c.r, c.g, c.b);
			}
		}
		color.needsUpdate = true;
	}
}
function clearEquipment() {
	for (const child of [...equipment.children]) {
		child.traverse((item) => {
			if (item.geometry) item.geometry.dispose();
		});
		equipment.remove(child);
	}
	weights = [];
	beltLines = [];
}
function placeCamera({ target, half, from }) {
	camera.position.copy(from).add(target);
	camera.left = (-half * width) / height;
	camera.right = (half * width) / height;
	camera.top = half;
	camera.bottom = -half;
	camera.updateProjectionMatrix();
	camera.lookAt(target);
	camera.updateMatrixWorld(true);
}
function setupPilot(kind) {
	let target, half, from;
	if (kind === "dumbbell-bench-press") {
		bench();
		target = V(0, 0.63, -0.91);
		half = 1.01;
		from = V(3.3, 2.0, 1.35);
	} else if (kind === "bodyweight-squat") {
		target = V(0, 0.84, 0);
		half = 1.0;
		from = V(3, 1.65, 3.7);
	} else {
		treadmill();
		target = V(0, 0.97, 0);
		half = 1.25;
		from = V(3.65, 1.95, 1.25);
	}
	return { target, half, from };
}
function update() {
	holder.updateMatrixWorld(true);
}
function reset(rot = 0, y = 0, z = 0) {
	holder.rotation.set(rot, 0, 0);
	holder.position.set(0, y, z);
	for (const [name, b] of bones) {
		const r = rest.get(name);
		b.position.copy(r.p);
		b.quaternion.copy(r.q);
	}
	update();
}
function worldP(name) {
	return bones.get(name).getWorldPosition(V());
}
function worldQ(name) {
	return bones.get(name).getWorldQuaternion(Q());
}
function setWorldQ(name, q) {
	const b = bones.get(name);
	const parent = b.parent.getWorldQuaternion(Q()).invert();
	b.quaternion.copy(parent.multiply(q));
	update();
}
function setWorldP(name, p) {
	const b = bones.get(name);
	b.position.copy(b.parent.worldToLocal(p.clone()));
	update();
}
function baseQ(name) {
	return holder.quaternion.clone().multiply(rest.get(name).worldQ);
}
function orient(name, direction) {
	if (direction.lengthSq() < 1e-10)
		throw new Error("Zero motion direction: " + name);
	const q = baseQ(name);
	const start = axisY.clone().applyQuaternion(q);
	const swing = Q().setFromUnitVectors(
		start.normalize(),
		direction.clone().normalize(),
	);
	setWorldQ(name, swing.multiply(q));
}
function tiltPelvis(pitch, position) {
	const base = baseQ("pelvis");
	setWorldQ("pelvis", Q().setFromAxisAngle(axisX, pitch).multiply(base));
	if (position) setWorldP("pelvis", position);
}
// Two-bone inverse kinematics keeps fixed lengths, solving the bend on a
// plane selected by the caller's pole direction. Positions are world-space metres.
function limbTo(first, second, terminal, target, pole) {
	const origin = worldP(first);
	const firstLength = bones.get(second).position.length();
	const secondLength = bones.get(terminal).position.length();
	const delta = target.clone().sub(origin);
	const dir =
		delta.lengthSq() > 1e-10 ? delta.clone().normalize() : V(0, -1, 0);
	const distance = clamp(
		delta.length(),
		Math.abs(firstLength - secondLength) + 0.001,
		firstLength + secondLength - 0.004,
	);
	const end = origin.clone().addScaledVector(dir, distance);
	let bend = pole.clone().addScaledVector(dir, -pole.dot(dir));
	if (bend.lengthSq() < 1e-8) {
		const fallback = Math.abs(dir.z) < 0.9 ? V(0, 0, 1) : V(1, 0, 0);
		bend = fallback.addScaledVector(dir, -fallback.dot(dir));
	}
	bend.normalize();
	const along =
		(firstLength * firstLength +
			distance * distance -
			secondLength * secondLength) /
		(2 * distance);
	const height = Math.sqrt(
		Math.max(0, firstLength * firstLength - along * along),
	);
	const joint = origin
		.clone()
		.addScaledVector(dir, along)
		.addScaledVector(bend, height);
	orient(first, joint.clone().sub(origin));
	orient(second, end.clone().sub(worldP(second)));
	return end;
}
function legs(side, target, pole = V(0, 0, 1), footTilt = 0) {
	const thigh = "thigh_" + side,
		calf = "calf_" + side,
		foot = "foot_" + side;
	limbTo(thigh, calf, foot, target, pole);
	setWorldQ(
		foot,
		Q().setFromAxisAngle(axisX, footTilt).multiply(rest.get(foot).worldQ),
	);
}
function armTo(side, target, pole = V(0, -1, 0), handDirection) {
	const upper = "upperarm_" + side,
		lower = "lowerarm_" + side,
		hand = "hand_" + side;
	const end = limbTo(upper, lower, hand, target, pole);
	orient(hand, handDirection ?? end.clone().sub(worldP(lower)));
	return end;
}
function arm(side, upper, lower, handDirection = lower) {
	orient("upperarm_" + side, upper);
	orient("lowerarm_" + side, lower);
	orient("hand_" + side, handDirection);
}
function handPose(side, direction) {
	const y = direction.clone().normalize();
	const reference = Math.abs(y.x) < 0.99 ? V(1, 0, 0) : V(0, 0, 1);
	const x = reference.addScaledVector(y, -reference.dot(y)).normalize();
	const z = x.clone().cross(y);
	setWorldQ(
		"hand_" + side,
		Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)),
	);
}
function grip(side, angle = 0.45) {
	for (const finger of ["index", "middle", "ring", "pinky"])
		for (const n of ["01", "02", "03"]) {
			const b = bones.get(finger + "_" + n + "_" + side);
			b.rotateX(angle);
		}
	update();
}
function squat(t) {
	reset();
	const down = (1 - Math.cos(2 * Math.PI * t)) / 2;
	tiltPelvis(
		0.04 + 0.34 * down,
		V(0, 0.895 - 0.36 * down, -0.015 - 0.17 * down),
	);
	for (const [side, s] of [
		["l", 1],
		["r", -1],
	]) {
		legs(side, rest.get("foot_" + side).worldP, V(s * 0.22, 0, 1));
		arm(side, V(s * 0.065, -0.02, 0.23), V(-s * 0.035, 0.035, 0.25));
		handPose(side, V(-s * 0.035, 0.035, 0.25));
		grip(side, 0.1);
	}
}
function press(t) {
	reset(-Math.PI / 2, 0.585, 0);
	const down = (1 - Math.cos(2 * Math.PI * t)) / 2;
	for (const [side, s, i] of [
		["l", 1, 0],
		["r", -1, 1],
	]) {
		legs(side, V(s * 0.21, 0.069, -0.32), V(s * 0.15, 1, 0.5));
		const upper = V(
			s * (0.015 + 0.21 * down),
			0.24 - 0.25 * down,
			0.008 + 0.1 * down,
		);
		const lower = V(-s * 0.018 * (1 - down), 0.25, -0.012 + 0.025 * down);
		arm(side, upper, lower, V(0, 1, 0));
		handPose(side, V(0, 1, 0));
		grip(side, 0.85);
		const hand = bones.get("hand_" + side);
		weights[i].position.copy(hand.localToWorld(V(0, 0.106, 0.026)));
		weights[i].quaternion.copy(worldQ("hand_" + side));
	}
}
function run(t) {
	reset();
	const phase = (t * 4) % 1,
		bounce = 0.017 * (1 - Math.cos(phase * 4 * Math.PI));
	tiltPelvis(0.09, V(0, 0.986 + bounce, 0));
	for (const [side, s, offset] of [
		["l", 1, 0],
		["r", -1, 0.5],
	]) {
		const p = (phase + offset) % 1;
		let z,
			y,
			footAngle = 0;
		if (p < 0.43) {
			const k = p / 0.43;
			z = 0.27 - 0.55 * k;
			y = 0.216;
			footAngle = -0.12 + 0.37 * smooth(k);
		} else {
			const k = (p - 0.43) / 0.57;
			z = -0.28 + 0.55 * smooth(k);
			y = 0.216 + 0.27 * Math.sin(Math.PI * k);
			footAngle = 0.25 - 0.37 * smooth(k) - 0.2 * Math.sin(Math.PI * k);
		}
		// Compensate for the heel/toe pivot to keep the stance sole at belt height.
		y += Math.max(0, 0.14 * Math.sin(footAngle), -0.055 * Math.sin(footAngle));
		legs(side, V(s * 0.125, y, z), V(s * 0.06, 0, 1), footAngle);
		const swing = -0.58 * Math.cos(2 * Math.PI * p);
		const upper = V(s * 0.048, -0.24 * Math.cos(swing), 0.24 * Math.sin(swing));
		const lower = V(
			-s * 0.028,
			-0.25 * Math.cos(swing + 1.49),
			0.25 * Math.sin(swing + 1.49),
		);
		arm(side, upper, lower);
		handPose(side, lower);
		grip(side, 0.48);
	}
	for (let i = 0; i < beltLines.length; i++)
		beltLines[i].position.z =
			-0.9 + ((((i * 0.15 - t * 4.2) % 1.8) + 1.8) % 1.8);
}
const pilotMotions = {
	5: {
		stem: "dumbbell-bench-press",
		setup: () => setupPilot("dumbbell-bench-press"),
		draw: press,
		seconds: 4,
	},
	143: {
		stem: "bodyweight-squat",
		setup: () => setupPilot("bodyweight-squat"),
		draw: squat,
		seconds: 4,
	},
	282: {
		stem: "treadmill-running",
		setup: () => setupPilot("treadmill-running"),
		draw: run,
		seconds: 3,
	},
};
const ctx = {
	T,
	V,
	Q,
	axisX,
	axisY,
	clamp,
	smooth,
	holder,
	equipment,
	bones,
	rest,
	reset,
	update,
	worldP,
	worldQ,
	setWorldP,
	setWorldQ,
	baseQ,
	orient,
	tiltPelvis,
	legs,
	arm,
	armTo,
	handPose,
	grip,
	mat,
	box,
	rod,
	dumbbell,
	dark,
	rubber,
	steel,
	teal,
	pad,
};
const families = {};
async function getMotion(ordinal) {
	if (pilotMotions[ordinal]) return pilotMotions[ordinal];
	let group;
	if (ordinal <= 96) group = "upper";
	else if (ordinal <= 142 || (ordinal >= 229 && ordinal <= 270))
		group = "arms-core";
	else if (ordinal <= 280) group = "lower";
	else group = "cardio";
	if (!families[group]) {
		const module = await import("/" + group + ".mjs");
		const factory = {
			upper: "createUpper",
			"arms-core": "createArmsCore",
			lower: "createLower",
			cardio: "createCardio",
		}[group];
		families[group] = module[factory](ctx);
	}
	const motion = families[group][ordinal];
	if (!motion) throw new Error("No motion for catalog exercise " + ordinal);
	return motion;
}
let activeMotion, activeOrdinal;
function validatePose() {
	for (const [name, b] of bones) {
		const p = b.getWorldPosition(V()),
			q = b.getWorldQuaternion(Q());
		if (
			![p.x, p.y, p.z, q.x, q.y, q.z, q.w].every(Number.isFinite) ||
			p.length() > 10
		)
			throw Error("Invalid bone pose for " + activeOrdinal + ": " + name);
	}
}
function fitCamera(cameraSpec) {
	// Sample the complete cycle, preserving the chosen angle while ensuring that
	// all joints and equipment stay visible within the image. Pilot framing stays fixed.
	let extent = 1;
	for (let i = 0; i < 16; i++) {
		activeMotion.draw(i / 16);
		validatePose();
		equipment.updateMatrixWorld(true);
		const sample = [];
		for (const b of bones.values())
			if (b.name !== "Root") sample.push(b.getWorldPosition(V()));
		const bounds = new T.Box3();
		for (const child of equipment.children)
			if (!child.userData.frameIgnore) bounds.expandByObject(child);
		if (!bounds.isEmpty()) {
			for (const x of [bounds.min.x, bounds.max.x])
				for (const y of [bounds.min.y, bounds.max.y])
					for (const z of [bounds.min.z, bounds.max.z]) sample.push(V(x, y, z));
		}
		for (const point of sample) {
			point.project(camera);
			extent = Math.max(
				extent,
				Math.abs(point.x) / 0.92,
				Math.abs(point.y) / 0.88,
			);
		}
	}
	if (extent > 1)
		placeCamera({ ...cameraSpec, half: cameraSpec.half * extent });
}
window.draw = (ordinal, phase) => {
	if (activeOrdinal !== Number(ordinal)) throw Error("Wrong selected motion");
	activeMotion.draw(phase);
	validatePose();
	renderer.render(scene, camera);
};
window.selectExercise = async (ordinal) => {
	activeOrdinal = Number(ordinal);
	activeMotion = await getMotion(activeOrdinal);
	if (activeMotion === undefined) throw Error("Missing movement");
	clearEquipment();
	outfitFor(activeOrdinal);
	reset();
	const cameraSpec = activeMotion.setup();
	placeCamera(cameraSpec);
	if (!pilotMotions[activeOrdinal] || thumbnailMode) fitCamera(cameraSpec);
	window.draw(activeOrdinal, 0);
	return activeMotion.seconds ?? 3;
};
// Crop the rendered subject (not the background) into a separate icon.
window.thumbnail = (ordinal, phase) => {
	if (!thumbnailMode) throw Error("Thumbnail renderer is not enabled");
	// Ignore decorative environmental surfaces, not the exercise equipment.
	for (const child of equipment.children)
		if (child.userData.frameIgnore) child.visible = false;
	const scratch = document.createElement("canvas");
	scratch.width = width;
	scratch.height = height;
	const ctx = scratch.getContext("2d", { willReadFrequently: true });
	let bounds;
	camera.zoom = 1;
	camera.updateProjectionMatrix();
	try {
		for (let attempt = 0; attempt < 8; attempt++) {
			window.draw(ordinal, phase);
			ctx.clearRect(0, 0, width, height);
			ctx.drawImage(renderer.domElement, 0, 0);
			const pixels = ctx.getImageData(0, 0, width, height).data;
			let left = width,
				top = height,
				right = -1,
				bottom = -1;
			for (let y = 0; y < height; y++)
				for (let x = 0; x < width; x++) {
					if (pixels[(y * width + x) * 4 + 3] === 0) continue;
					left = Math.min(left, x);
					top = Math.min(top, y);
					right = Math.max(right, x);
					bottom = Math.max(bottom, y);
				}
			if (right < left) throw Error("Empty thumbnail");
			if (left > 1 && top > 1 && right < width - 2 && bottom < height - 2) {
				bounds = { left, top, w: right - left + 1, h: bottom - top + 1 };
				break;
			}
			camera.zoom *= 0.8;
			camera.updateProjectionMatrix();
		}
		if (!bounds) throw Error("Clipped thumbnail");
		const { left, top, w, h } = bounds;
		const out = document.createElement("canvas");
		out.width = out.height = 128;
		const scale = 116 / Math.max(w, h);
		const output = out.getContext("2d");
		output.imageSmoothingQuality = "high";
		output.drawImage(
			scratch,
			left,
			top,
			w,
			h,
			(128 - w * scale) / 2,
			(128 - h * scale) / 2,
			w * scale,
			h * scale,
		);
		return out.toDataURL("image/png").split(",")[1];
	} finally {
		camera.zoom = 1;
		camera.updateProjectionMatrix();
	}
};
// Render each pose independently of wall-clock time. Software rendering can be
// slower than real time; explicit frame timestamps still produce smooth media.
window.record = async (kind, seconds = 3) => {
	if (activeOrdinal !== Number(kind)) await window.selectExercise(kind);
	const fps = 24,
		frameCount = seconds * fps;
	const candidates = [
		{ codec: "vp09.00.10.08", webm: "V_VP9" },
		{ codec: "vp8", webm: "V_VP8" },
	];
	let chosen;
	for (const candidate of candidates) {
		const config = {
			codec: candidate.codec,
			width,
			height,
			bitrate: 1600000,
			framerate: fps,
		};
		if ((await VideoEncoder.isConfigSupported(config)).supported) {
			chosen = { ...candidate, config };
			break;
		}
	}
	if (!chosen) throw Error("No supported WebM video encoder");
	const muxer = new Muxer({
		target: new ArrayBufferTarget(),
		video: { codec: chosen.webm, width, height, frameRate: fps },
	});
	let encodingError;
	const encoder = new VideoEncoder({
		output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
		error: (error) => {
			encodingError = error;
		},
	});
	try {
		encoder.configure(chosen.config);
		for (let n = 0; n < frameCount; n++) {
			if (encodingError) throw encodingError;
			window.draw(kind, n / frameCount);
			const stamp = Math.round((n * 1000000) / fps);
			const frame = new VideoFrame(renderer.domElement, {
				timestamp: stamp,
				duration: Math.round(((n + 1) * 1000000) / fps) - stamp,
			});
			try {
				encoder.encode(frame, { keyFrame: n % fps === 0 });
			} finally {
				frame.close();
			}
			if (encoder.encodeQueueSize > 5) await encoder.flush();
			// Let the encoding thread consume queued frames.
			await new Promise((resolve) => setTimeout(resolve, 0));
		}
		await encoder.flush();
		if (encodingError) throw encodingError;
	} finally {
		if (encoder.state !== "closed") encoder.close();
	}
	muxer.finalize();
	const blob = new Blob([muxer.target.buffer], { type: "video/webm" });
	return new Promise((resolve) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result.split(",")[1]);
		reader.readAsDataURL(blob);
	});
};
window.ready = true;
