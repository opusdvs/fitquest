// Motion recipes for the lower-body catalogue. Coordinates are metres in the
// approved character's frame (+Y up, +Z forward, +X the left side).
export function createLower(ctx) {
	const {
		T,
		V,
		Q,
		axisX,
		axisY,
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
	} = ctx;
	const clips = {};
	const sides = [
		["l", 1],
		["r", -1],
	];
	const pi = Math.PI;
	const cycle = (t) => (1 - Math.cos(2 * pi * t)) / 2;
	const lerp = (a, b, t) => a + (b - a) * t;
	const bandMat = mat("#c78945", 0.8);
	const cableMat = mat("#414b50", 0.7);
	const accent = mat("#758d8c", 0.65);
	const cam = (
		target = V(0, 0.85, 0),
		half = 1.04,
		from = V(3.2, 1.65, 3.2),
	) => ({ target, half, from });
	const add = (numbers, build) => {
		for (const [number, options] of numbers) {
			if (clips[number])
				throw new Error("Duplicate lower-body recipe " + number);
			clips[number] = build(options);
		}
	};
	function group(position = V()) {
		const g = new T.Group();
		g.position.copy(position);
		equipment.add(g);
		return g;
	}
	function line(group, material = cableMat, radius = 0.01) {
		return rod(group, V(), V(0, 1, 0), radius, material);
	}
	function aimLine(mesh, a, b) {
		const d = b.clone().sub(a);
		const length = d.length();
		mesh.visible = length > 0.001;
		if (!mesh.visible) return;
		mesh.position.copy(a).add(b).multiplyScalar(0.5);
		mesh.quaternion.setFromUnitVectors(axisY, d.normalize());
		mesh.scale.y = length;
	}
	function plate(g, x, radius = 0.145, thickness = 0.035) {
		return rod(
			g,
			V(x - thickness / 2, 0, 0),
			V(x + thickness / 2, 0, 0),
			radius,
			rubber,
			32,
		);
	}
	function barbell(width = 1.32, plateRadius = 0.14) {
		const g = group();
		rod(g, V(-width / 2, 0, 0), V(width / 2, 0, 0), 0.016, steel);
		for (const s of [-1, 1]) {
			plate(g, s * (width / 2 - 0.1), plateRadius, 0.045);
			plate(g, s * (width / 2 - 0.16), plateRadius * 0.86);
			rod(
				g,
				V(s * (width / 2 - 0.045), 0, 0),
				V(s * (width / 2 - 0.015), 0, 0),
				0.036,
				steel,
			);
		}
		return g;
	}
	function kettlebell() {
		const g = group();
		const body = new T.Mesh(new T.SphereGeometry(0.082, 20, 16), rubber);
		body.scale.set(1, 0.92, 1);
		body.position.y = -0.115;
		body.castShadow = true;
		body.receiveShadow = true;
		g.add(body);
		rod(g, V(-0.047, -0.065, 0), V(-0.062, 0.006, 0), 0.018, steel);
		rod(g, V(0.047, -0.065, 0), V(0.062, 0.006, 0), 0.018, steel);
		rod(g, V(-0.062, 0.006, 0), V(0.062, 0.006, 0), 0.018, steel);
		return g;
	}
	function frame(x, y, z, height = 1.8, width = 0.7) {
		const g = group(V(x, y, z));
		box(g, [width, 0.06, 0.62], [0, 0.03, 0], dark);
		rod(
			g,
			V(-width / 2 + 0.055, 0.04, 0),
			V(-width / 2 + 0.055, height, 0),
			0.034,
			steel,
		);
		rod(
			g,
			V(width / 2 - 0.055, 0.04, 0),
			V(width / 2 - 0.055, height, 0),
			0.034,
			steel,
		);
		box(g, [width, 0.1, 0.1], [0, height, 0], dark);
		return g;
	}
	function weightStack(g, pos = [0, 0.4, 0]) {
		const [x, y, z] = pos;
		for (let i = 0; i < 7; i++)
			box(g, [0.25, 0.055, 0.2], [x, y + i * 0.059, z], rubber);
		rod(g, V(x - 0.07, 0.08, z), V(x - 0.07, 1.24, z), 0.012, steel);
		rod(g, V(x + 0.07, 0.08, z), V(x + 0.07, 1.24, z), 0.012, steel);
	}
	function rack(z = -0.31, smith = false) {
		const g = group();
		for (const s of [-1, 1]) {
			box(g, [0.095, 0.065, 1.05], [s * 0.69, 0.033, z + 0.15], dark);
			rod(g, V(s * 0.69, 0.05, z), V(s * 0.69, 1.95, z), 0.034, steel);
			if (smith)
				rod(
					g,
					V(s * 0.58, 0.05, z + 0.07),
					V(s * 0.58, 1.87, z + 0.07),
					0.021,
					steel,
				);
			box(g, [0.1, 0.06, 0.31], [s * 0.69, 0.62, z + 0.12], dark);
		}
		box(g, [1.48, 0.09, 0.13], [0, 1.93, z], dark);
		return g;
	}
	function bench({
		x = 0,
		y = 0.48,
		z = 0,
		width = 0.36,
		depth = 0.55,
		back = false,
		tilt = 0,
	} = {}) {
		const g = group(V(x, 0, z));
		box(g, [width, 0.08, depth], [0, y - 0.04, 0], pad);
		for (const s of [-1, 1]) {
			box(g, [0.56, 0.055, 0.13], [0, 0.028, s * depth * 0.32], dark);
			box(
				g,
				[0.08, Math.max(0.1, y - 0.08), 0.08],
				[0, (y - 0.08) / 2, s * depth * 0.32],
				steel,
			);
		}
		if (back) {
			const backrest = box(
				g,
				[width, 0.085, 0.65],
				[0, y + 0.31, -depth * 0.5 - 0.09],
				pad,
			);
			backrest.rotation.x = pi / 2 + tilt;
			rod(
				g,
				V(0, 0.08, -depth * 0.46),
				V(0, y + 0.54, -depth * 0.64),
				0.035,
				steel,
			);
		}
		return g;
	}
	function block(y = 0.3, z = 0.45, width = 0.62, depth = 0.55) {
		const g = group(V(0, 0, z));
		box(g, [width, y, depth], [0, y / 2, 0], dark);
		box(g, [width - 0.02, 0.024, depth - 0.02], [0, y - 0.012, 0], rubber);
		return g;
	}
	function floorMat(width = 0.7, depth = 2.0, z = 0) {
		return box(equipment, [width, 0.016, depth], [0, 0.008, z], accent);
	}
	function anchorBody(modelName, target) {
		// Translation only; the holder's orientation remains the chosen torso pose.
		holder.position.add(target.clone().sub(worldP(modelName)));
		update();
	}
	function posture(pelvis, pitch = 0) {
		reset();
		tiltPelvis(pitch, pelvis);
	}
	// Keep IK targets inside the maximum anatomical reach before solving.
	function fitPlantedFeet(targets) {
		let drop = 0;
		for (const [side, target] of targets) {
			const hip = worldP("thigh_" + side);
			const knee = worldP("calf_" + side);
			const ankle = worldP("foot_" + side);
			const reach = hip.distanceTo(knee) + knee.distanceTo(ankle) - 0.008;
			const horizontal = Math.hypot(hip.x - target.x, hip.z - target.z);
			drop = Math.max(
				drop,
				hip.y -
					target.y -
					Math.sqrt(Math.max(0, reach * reach - horizontal * horizontal)),
			);
		}
		holder.position.y -= drop;
		update();
	}
	function plant(side, point, pole, tilt = 0, yaw = 0) {
		legs(side, point, pole, tilt);
		if (yaw) {
			setWorldQ(
				"foot_" + side,
				Q()
					.setFromAxisAngle(axisY, yaw)
					.multiply(worldQ("foot_" + side)),
			);
		}
	}
	function directLeg(
		side,
		upper,
		lower,
		footPitch = 0,
		yaw = 0,
		useBase = false,
	) {
		orient("thigh_" + side, upper);
		orient("calf_" + side, lower);
		const base = useBase
			? baseQ("foot_" + side)
			: rest.get("foot_" + side).worldQ.clone();
		const q = Q().setFromAxisAngle(axisX, footPitch).multiply(base);
		if (yaw) q.premultiply(Q().setFromAxisAngle(axisY, yaw));
		setWorldQ("foot_" + side, q);
	}
	function freeArms(mode = "forward") {
		for (const [side, s] of sides) {
			if (mode === "down") {
				const direction = V(s * 0.045, -1, 0.025);
				arm(side, direction, V(0, -1, 0.025));
				handPose(side, V(0, -1, 0.025));
				grip(side, 0.7);
			} else if (mode === "hips") {
				arm(side, V(s * 0.085, -0.22, 0.02), V(-s * 0.065, -0.1, -0.03));
				handPose(side, V(0, -1, 0.1));
				grip(side, 0.2);
			} else {
				arm(side, V(s * 0.065, -0.02, 0.23), V(-s * 0.035, 0.035, 0.25));
				handPose(side, V(-s * 0.035, 0.035, 0.25));
				grip(side, 0.12);
			}
		}
	}
	function handAt(
		side,
		target,
		direction = V(0, 1, 0),
		pole = V(0, -1, 0),
		angle = 0.8,
	) {
		// Target is the centre of the grasp, not the bone origin.
		const d = direction.clone().normalize();
		armTo(side, target.clone().addScaledVector(d, -0.098), pole, d);
		handPose(side, d);
		grip(side, angle);
	}
	function handGear(g, side, hang = false) {
		if (!g) return;
		g.position.copy(bones.get("hand_" + side).localToWorld(V(0, 0.104, 0.02)));
		if (hang) g.quaternion.identity();
		else g.quaternion.copy(worldQ("hand_" + side));
	}
	function barAt(bar, center, spread = 0.36, style = "normal") {
		bar.position.copy(center);
		for (const [side, s] of sides) {
			const target = center.clone().add(V(s * spread, 0, 0));
			const direction =
				style === "front"
					? V(0, 0.35, -1)
					: style === "back"
						? V(0, 0.2, -1)
						: V(0, -0.2, 1);
			const pole =
				style === "front"
					? V(0, 0.35, 1)
					: style === "back"
						? V(s * 0.3, -1, -0.7)
						: V(s * 0.4, -1, 0);
			handAt(side, target, direction, pole);
		}
	}
	function sideLoad(spec) {
		if (spec === "dumbbell") return sides.map(() => dumbbell());
		if (spec === "kettlebells") return sides.map(() => kettlebell());
		return [];
	}
	function placeSide(load, kind, one = false) {
		for (const [i, [side, s]] of sides.entries()) {
			if (one && i === 1) continue;
			handGear(load[i], side, kind === "kettlebells");
			// Neutral grip: dumbbell shaft points front-to-back.
			if (kind === "dumbbell" && load[i])
				load[i].quaternion.setFromAxisAngle(axisY, pi / 2);
		}
	}
	function cableStation(x, z) {
		const g = frame(x, 0, z, 1.74, 0.37);
		weightStack(g);
		box(g, [0.19, 0.18, 0.22], [0, 0.21, 0.13], dark);
		rod(g, V(-0.17, 0.1, 0.13), V(0.17, 0.1, 0.13), 0.022, steel);
		return g;
	}
	function ankleCuff(side) {
		const g = group();
		rod(g, V(0, -0.036, 0), V(0, 0.036, 0), 0.051, rubber, 20);
		return g;
	}
	function cuffAt(g, side) {
		const ankle = worldP("foot_" + side);
		const knee = worldP("calf_" + side);
		const d = knee.clone().sub(ankle).normalize();
		const p = ankle.clone().addScaledVector(d, 0.055);
		g.position.copy(p);
		g.quaternion.setFromUnitVectors(axisY, d);
		return p;
	}
	function loopAround(a, b, segments) {
		// Ellipse in the transverse plane, with a small front/back offset.
		const mid = a.clone().lerp(b, 0.5);
		const across = b.clone().sub(a);
		const radius = across.length() / 2 + 0.08;
		const u = across.normalize();
		const v = V(0, 0, 1);
		if (Math.abs(u.dot(v)) > 0.9) v.set(0, 1, 0);
		v.addScaledVector(u, -v.dot(u)).normalize();
		const point = (i) =>
			mid
				.clone()
				.addScaledVector(u, radius * Math.cos((2 * pi * i) / segments.length))
				.addScaledVector(v, 0.075 * Math.sin((2 * pi * i) / segments.length));
		for (let i = 0; i < segments.length; i++)
			aimLine(segments[i], point(i), point((i + 1) % segments.length));
	}

	// Squat family: the centre of resistance, stance and machine geometry vary
	// by exercise. Free-weight variants keep both feet planted during the cycle.
	function squatRecipe(kind) {
		let bar,
			load = [],
			kb,
			machinePad,
			shoulderPads = [],
			hackHandles = [],
			chain,
			belt,
			handles;
		return {
			setup() {
				if (["back", "front", "zercher", "box", "smith"].includes(kind)) {
					bar = barbell();
					rack(kind === "smith" ? -0.17 : -0.48, kind === "smith");
				}
				if (kind === "box") block(0.45, -0.255, 0.59, 0.4);
				if (kind === "dumbbell") load = sideLoad("dumbbell");
				if (["goblet", "sumo"].includes(kind)) kb = kettlebell();
				if (kind === "hack") {
					const g = group();
					box(g, [0.8, 0.08, 0.96], [0, 0.045, -0.08], dark);
					for (const s of [-1, 1]) {
						rod(g, V(s * 0.4, 0.13, 0.2), V(s * 0.4, 1.65, -0.55), 0.03, steel);
						rod(
							g,
							V(s * 0.5, 0.09, -0.53),
							V(s * 0.4, 1.62, -0.55),
							0.036,
							dark,
						);
					}
					machinePad = group();
					const back = box(
						machinePad,
						[0.38, 0.08, 0.62],
						[0, 0.21, -0.14],
						pad,
					);
					back.rotation.x = pi / 2 - 0.4;
					for (const s of [-1, 1]) {
						shoulderPads.push(
							box(machinePad, [0.115, 0.07, 0.22], [0, 0, 0], pad),
						);
						hackHandles.push(line(machinePad, rubber, 0.025));
					}
					const platform = box(g, [0.62, 0.07, 0.56], [0, 0.125, 0.16], dark);
					platform.rotation.x = -0.1;
				}
				if (kind === "belt") {
					const g = group();
					for (const s of [-1, 1]) {
						box(g, [0.23, 0.08, 0.72], [s * 0.27, 0.04, 0], dark);
						rod(
							g,
							V(s * 0.42, 0.08, 0.35),
							V(s * 0.42, 1.13, 0.35),
							0.027,
							steel,
						);
						rod(
							g,
							V(s * 0.42, 1.13, 0.35),
							V(s * 0.18, 1.13, 0.35),
							0.025,
							rubber,
						);
					}
					weightStack(g, [0, 0.05, 0.47]);
					belt = box(equipment, [0.34, 0.09, 0.21], [0, 0.89, 0], rubber);
					chain = line(equipment, steel, 0.013);
				}
				return cam(
					V(0, 0.9, 0),
					["back", "front", "zercher", "box", "smith", "hack"].includes(kind)
						? 1.18
						: 1.06,
					V(3.55, 1.45, 3.4),
				);
			},
			draw(t) {
				const p = cycle(t);
				const wide = kind === "sumo";
				const depth = kind === "box" ? 0.31 : kind === "hack" ? 0.33 : 0.35;
				const pitch =
					kind === "front" || kind === "goblet" || kind === "zercher"
						? 0.025 + 0.15 * p
						: kind === "hack"
							? -0.4
							: kind === "smith"
								? 0.03 + 0.1 * p
								: 0.045 + 0.32 * p;
				const y =
					0.895 -
					depth * p +
					(kind === "hack" ? 0.11 : kind === "belt" ? 0.07 : 0);
				const z =
					kind === "smith"
						? -0.07
						: kind === "hack"
							? -0.12 + 0.17 * p
							: -0.015 - 0.14 * p;
				posture(V(0, y, z), pitch);
				if (wide)
					fitPlantedFeet(
						sides.map(([side, s]) => [side, V(s * 0.36, 0.069, 0.025)]),
					);
				for (const [side, s] of sides) {
					plant(
						side,
						V(
							s * (wide ? 0.36 : 0.19),
							kind === "hack" ? 0.229 : kind === "belt" ? 0.145 : 0.069,
							kind === "hack" ? 0.22 : 0.025,
						),
						V(s * (wide ? 0.65 : 0.23), 0, 1),
						kind === "hack" ? 0.1 : 0,
						s * (wide ? 0.4 : 0.1),
					);
				}
				if (bar) {
					const shoulder = worldP("neck_01");
					let center = shoulder.clone().add(V(0, -0.105, -0.075));
					if (kind === "front")
						center = shoulder.clone().add(V(0, -0.092, 0.12));
					if (kind === "zercher")
						center = worldP("spine_02").add(V(0, -0.08, 0.27));
					if (kind === "smith") center.z = -0.1;
					barAt(
						bar,
						center,
						kind === "zercher" ? 0.19 : kind === "front" ? 0.26 : 0.37,
						kind === "front" ? "front" : kind === "zercher" ? "normal" : "back",
					);
					if (kind === "zercher") {
						// Cradle the shaft in the elbow creases, forearms folded upwards.
						for (const [side, s] of sides) {
							arm(side, V(s * 0.06, -0.2, 0.16), V(-s * 0.03, 0.2, 0.11));
							handPose(side, V(0, 0.9, 0.4));
							grip(side, 0.2);
						}
						bar.position.copy(
							worldP("lowerarm_l")
								.lerp(worldP("lowerarm_r"), 0.5)
								.add(V(0, 0.035, 0.045)),
						);
					}
				} else if (kind === "dumbbell") {
					freeArms("down");
					placeSide(load, kind);
				} else if (kb) {
					const center =
						kind === "sumo"
							? worldP("pelvis").add(V(0, -0.22, 0.2))
							: worldP("spine_03").add(V(0, 0.025, 0.26));
					kb.position.copy(center);
					for (const [side, s] of sides)
						handAt(
							side,
							center.clone().add(V(s * 0.045, 0, 0)),
							V(0, 0.45, 0.9),
							V(s * 0.5, -1, 0),
						);
				} else if (kind === "hack") {
					machinePad.position.copy(worldP("pelvis")).add(V(0, 0.02, -0.05));
					for (const [i, [side, s]] of sides.entries()) {
						const shoulder = worldP("upperarm_" + side)
							.sub(machinePad.position)
							.add(V(s * 0.038, 0.03, -0.045));
						shoulderPads[i].position.copy(shoulder);
						const end = shoulder.clone().add(V(s * 0.025, -0.13, 0.13));
						aimLine(hackHandles[i], shoulder.clone().add(V(0, 0, 0.075)), end);
						handAt(
							side,
							end
								.clone()
								.add(machinePad.position)
								.add(V(0, 0.035, -0.02)),
							V(0, 1, -0.2),
							V(s * 0.4, -1, 0),
						);
					}
				} else if (kind === "belt") {
					belt.position.copy(worldP("pelvis")).add(V(0, 0.065, 0));
					aimLine(
						chain,
						belt.position.clone().add(V(0, -0.06, 0.08)),
						V(0, 0.11, 0.38),
					);
					for (const [side, s] of sides)
						handAt(
							side,
							V(s * 0.22, 1.13, 0.35),
							V(0, 0, 1),
							V(s * 0.3, -1, 0),
						);
				} else freeArms();
			},
		};
	}
	add(
		[
			[144, "back"],
			[145, "front"],
			[146, "zercher"],
			[147, "box"],
			[148, "smith"],
			[149, "dumbbell"],
			[150, "goblet"],
			[151, "hack"],
			[152, "belt"],
			[280, "sumo"],
		],
		squatRecipe,
	);

	// Guided leg press. The moving platform is aligned with its guide rails;
	// knee extension and flexion keep the participant's back on the seat.
	function pressRecipe(kind) {
		const angled = kind !== "horizontal",
			single = kind === "single",
			calf = kind === "calf";
		let sled;
		const path = angled ? V(0, 0.59, 0.81).normalize() : V(0, 0, 1);
		const low = angled ? V(0, 0.63, 0.27) : V(0, 0.51, 0.38);
		const pitch = angled ? -0.68 : -0.1;
		return {
			setup() {
				const g = group();
				box(g, [0.77, 0.1, 1.88], [0, 0.05, 0.2], dark);
				const seat = box(g, [0.4, 0.09, 0.43], [0, 0.39, -0.27], pad);
				seat.rotation.x = -0.24;
				const backrest = box(g, [0.39, 0.085, 0.78], [0, 0.72, -0.49], pad);
				backrest.rotation.x = pi / 2 + pitch;
				for (const s of [-1, 1]) {
					rod(
						g,
						low
							.clone()
							.add(V(s * 0.39, 0, 0))
							.addScaledVector(path, -0.54),
						low
							.clone()
							.add(V(s * 0.39, 0, 0))
							.addScaledVector(path, 0.8),
						0.035,
						steel,
					);
					rod(
						g,
						V(s * 0.45, 0.05, 1.2),
						low
							.clone()
							.add(V(s * 0.39, 0, 0))
							.addScaledVector(path, 0.8),
						0.034,
						dark,
					);
					rod(
						g,
						V(s * 0.25, 0.41, -0.3),
						V(s * 0.25, 0.61, -0.16),
						0.024,
						rubber,
					);
				}
				if (!angled) weightStack(g, [0.5, 0.15, 0.4]);
				sled = group();
				const plate = box(sled, [0.69, 0.075, 0.47], [0, 0, 0], rubber);
				plate.rotation.x = Math.atan2(path.z, path.y);
				for (const s of [-1, 1]) {
					rod(sled, V(s * 0.34, -0.1, 0), V(s * 0.51, -0.1, 0), 0.025, steel);
					rod(
						sled,
						V(s * 0.41, -0.1, 0),
						V(s * 0.48, -0.1, 0),
						0.12,
						rubber,
						24,
					);
				}
				return cam(V(0, 0.78, 0.12), 1.23, V(3.65, 1.55, 2.55));
			},
			draw(t) {
				const p = cycle(t);
				reset(pitch);
				anchorBody("pelvis", V(0, 0.49, -0.27));
				const pos = calf
					? low.clone().addScaledVector(path, 0.33 + 0.035 * p)
					: low.clone().addScaledVector(path, 0.24 * (1 - p));
				const plantar = calf ? -0.15 + 0.3 * p : 0;
				const footPitch = Math.atan2(path.z, path.y) - pi + plantar;
				const soleGap = calf
					? 0.0375 + 0.067 * Math.cos(plantar) + 0.13 * Math.sin(plantar)
					: 0.105;
				sled.position.copy(pos);
				for (const [side, s] of sides) {
					const working = !single || side === "l";
					if (working) {
						const ankle = pos
							.clone()
							.addScaledVector(path, -soleGap)
							.addScaledVector(V(0, -path.z, path.y), 0.045)
							.add(V(s * (single ? 0.1 : 0.19), 0, 0));
						plant(side, ankle, V(s * 0.12, 0.85, -0.25), footPitch);
					} else {
						plant(side, V(s * 0.31, 0.145, -0.04), V(0, 0, 1));
					}
					handAt(
						side,
						V(s * 0.25, 0.56, -0.18),
						V(0, 1, 0.35),
						V(s * 0.3, -1, -0.2),
					);
				}
			},
		};
	}
	// The one-leg press uses the inclined platform, and the calf press changes
	// primarily the ankle angle with the knees almost extended.
	add(
		[
			[153, "angle"],
			[154, "horizontal"],
			[155, "single"],
			[225, "calf"],
		],
		pressRecipe,
	);

	// Seated knee extension/curl: fixed hip and thigh, independent shin arc.
	function seatedKneeRecipe(kind) {
		const extension =
			kind === "extension" ||
			kind === "extension-one" ||
			kind === "extension-band";
		const one = kind === "extension-one",
			band = kind === "extension-band";
		let rollers = [],
			links = [],
			bands = [];
		return {
			setup() {
				bench({ y: 0.53, z: -0.08, width: 0.4, depth: 0.54, back: true });
				if (band) {
					bands = sides.map(() => line(equipment, bandMat, 0.013));
				} else {
					const g = frame(0.55, 0, -0.14, 1.31, 0.33);
					weightStack(g, [0, 0.1, 0]);
					for (const [side, s] of sides) {
						rollers.push(
							rod(equipment, V(-0.12, 0, 0), V(0.12, 0, 0), 0.065, pad),
						);
						links.push(line(equipment, steel, 0.023));
						rod(
							equipment,
							V(s * 0.24, 0.15, 0.32),
							V(s * 0.24, 0.63, 0.32),
							0.027,
							steel,
						);
					}
					if (!extension)
						box(equipment, [0.42, 0.08, 0.13], [0, 0.69, 0.21], pad);
				}
				return cam(V(0, 0.71, 0.13), 1.04, V(3.55, 1.48, 2.7));
			},
			draw(t) {
				const p = cycle(t);
				posture(V(0, 0.645, -0.12), -0.055);
				for (const [i, [side, s]] of sides.entries()) {
					let theta = extension ? lerp(0.1, 1.51, p) : lerp(1.4, -0.13, p);
					if (one && i === 1) theta = 0.1;
					directLeg(
						side,
						V(0, 0.015, 1),
						V(0, -Math.cos(theta), Math.sin(theta)),
						-theta + 0.12,
					);
					const knee = worldP("calf_" + side),
						ankle = worldP("foot_" + side);
					const roller = ankle
						.clone()
						.lerp(knee, 0.14)
						.add(V(0, extension ? 0.01 : -0.015, extension ? 0.055 : -0.055));
					if (band)
						aimLine(
							bands[i],
							V(s * 0.15, 0.1, -0.27),
							ankle.clone().lerp(knee, 0.13),
						);
					else {
						rollers[i].position.copy(roller);
						aimLine(
							links[i],
							knee.clone().add(V(s * 0.11, 0, 0)),
							roller.clone().add(V(s * 0.11, 0, 0)),
						);
					}
				}
				for (const [side, s] of sides)
					handAt(
						side,
						V(s * 0.23, 0.58, -0.04),
						V(0, -1, 0.1),
						V(s * 0.3, 0, -1),
						0.4,
					);
			},
		};
	}
	add(
		[
			[156, "extension"],
			[157, "extension-one"],
			[158, "extension-band"],
			[204, "curl"],
		],
		seatedKneeRecipe,
	);

	function lungeRecipe(kind) {
		let load = [],
			bar,
			stepBox;
		const smith = kind === "bulgarian-smith",
			bulg = kind === "bulgarian" || smith;
		const backward = kind === "backward",
			walking = kind === "walking",
			lateral = kind === "lateral";
		const hasBar = kind === "barbell" || smith,
			hasLoad = [
				"dumbbell",
				"walking",
				"bulgarian",
				"backward",
				"lateral",
				"step",
			].includes(kind);
		return {
			setup() {
				if (hasLoad) load = sideLoad("dumbbell");
				if (hasBar) {
					bar = barbell();
					rack(smith ? -0.17 : -0.52, smith);
				}
				if (bulg) stepBox = block(0.4, -0.48, 0.55, 0.38);
				if (kind === "step") stepBox = block(0.3, 0.45, 0.65, 0.52);
				return cam(V(0, 0.82, 0.08), hasBar ? 1.2 : 1.08, V(3.35, 1.5, 2.95));
			},
			draw(t) {
				const q = ((t % 1) + 1) % 1;
				if (kind === "step") {
					const p = cycle(q);
					posture(
						V(0, lerp(0.91, 1.185, p), lerp(0.04, 0.44, p)),
						0.1 * (1 - p),
					);
					plant("l", V(0.16, 0.369, 0.45), V(0, 0, 1));
					const lift = Math.sin(pi * p) * 0.11;
					plant(
						"r",
						V(-0.19, lerp(0.069, 0.369, p) + lift, lerp(-0.04, 0.3, p)),
						V(0, 0, 1),
					);
					freeArms("down");
					placeSide(load, "dumbbell");
					return;
				}
				if (walking) {
					const u = (q * 2) % 1,
						lead = q < 0.5 ? "l" : "r";
					const rise = smooth(Math.min(1, u / 0.32));
					const step = smooth(Math.min(1, Math.max(0, (u - 0.32) / 0.4)));
					const settle = smooth(Math.min(1, Math.max(0, (u - 0.72) / 0.28)));
					const view = 0.56 * u;
					posture(
						V(
							0,
							0.59 + 0.27 * rise - 0.27 * settle,
							0.26 * rise + 0.3 * step - view,
						),
						0.12 + 0.08 * (1 - rise + settle),
					);
					const targets = sides.map(([side, s]) => {
						const front = side === lead;
						return [
							side,
							V(
								s * 0.18,
								0.069 + (front ? 0 : 0.14 * Math.sin(pi * step)),
								(front ? 0.28 : lerp(-0.28, 0.84, step)) - view,
							),
						];
					});
					fitPlantedFeet(targets);
					for (const [side, point] of targets) plant(side, point, V(0, 0, 1));
					freeArms("down");
					placeSide(load, "dumbbell");
					return;
				}
				const half = q;
				const work = "l",
					sign = work === "l" ? 1 : -1;
				let d, moved, other, hip;
				if (bulg) {
					d = cycle(half);
					moved = V(0.17, 0.069, 0.34);
					other = V(-0.16, 0.465, -0.51);
					hip = V(0.03, 0.89 - 0.29 * d, 0.1 - 0.055 * d);
				} else {
					const step =
						half < 0.22
							? smooth(half / 0.22)
							: half > 0.78
								? smooth((1 - half) / 0.22)
								: 1;
					d = half < 0.22 || half > 0.78 ? 0 : cycle((half - 0.22) / 0.56);
					const swing =
						half < 0.22 || half > 0.78 ? 0.14 * Math.sin(pi * step) : 0;
					moved = lateral
						? V(sign * (0.19 + 0.44 * step), 0.069 + swing, 0)
						: V(sign * 0.19, 0.069 + swing, (backward ? -1 : 1) * 0.56 * step);
					other = V(-sign * 0.19, 0.069, 0);
					hip = lateral
						? V(sign * 0.26 * step * d, 0.895 - 0.27 * d, -0.02 - 0.1 * d)
						: V(
								0,
								0.895 - 0.27 * d,
								(backward ? -1 : 1) * (0.19 * step - 0.05 * d),
							);
				}
				posture(hip, lateral ? 0.08 + 0.3 * d : 0.04 + 0.16 * d);
				for (const [side, s] of sides) {
					const isWork = side === work;
					const target = isWork ? moved : other;
					const rear = bulg
						? !isWork
						: !lateral && (backward ? isWork : !isWork);
					const tilt = rear ? 0.3 * d + (bulg ? 0.3 : 0) : 0;
					plant(
						side,
						target.clone().add(V(0, 0.13 * Math.sin(tilt), 0)),
						V(s * (lateral ? 0.35 : 0.08), 0, 1),
						tilt,
						s * (lateral ? 0.22 : 0.06),
					);
				}
				if (bar) {
					const c = worldP("neck_01").add(V(0, -0.11, -0.09));
					if (smith) c.z = -0.1;
					barAt(bar, c, 0.37, "back");
				} else if (hasLoad) {
					freeArms("down");
					placeSide(load, "dumbbell");
				} else freeArms();
			},
		};
	}
	add(
		[
			[159, "body"],
			[160, "dumbbell"],
			[161, "barbell"],
			[162, "walking"],
			[163, "bulgarian"],
			[164, "bulgarian-smith"],
			[190, "step"],
			[191, "backward"],
			[278, "lateral"],
		],
		lungeRecipe,
	);

	function singleJumpRecipe(kind) {
		const jumpArms = (swing) => {
			for (const [side, s] of sides) {
				arm(
					side,
					V(s * 0.07, -1 + 0.9 * Math.max(0, swing), swing),
					V(s * 0.015, -1 + 0.95 * Math.max(0, swing), swing),
				);
				handPose(side, V(0, -1 + 0.95 * Math.max(0, swing), swing));
				grip(side, 0.22);
			}
		};
		return {
			seconds: 4,
			setup() {
				if (kind === "box") block(0.33, 0.55, 0.7, 0.59);
				return cam(V(0, 0.95, 0.18), 1.23, V(3.35, 1.35, 3.1));
			},
			draw(t) {
				if (kind === "pistol") {
					const p = cycle(t);
					posture(V(-0.16, 0.89 - 0.36 * p, -0.02 - 0.16 * p), 0.08 + 0.35 * p);
					fitPlantedFeet([["r", V(-0.19, 0.069, 0.025)]]);
					plant("r", V(-0.19, 0.069, 0.025), V(0, 0, 1));
					directLeg(
						"l",
						V(0.03, -1 + 1.02 * p, 0.05 + 0.99 * p),
						V(0, -1 + 1.02 * p, 0.05 + 0.99 * p),
						-0.88 * p,
					);
					freeArms();
					return;
				}
				// Step backwards off the box one foot at a time. The moving foot
				// clears the edge before lowering to the floor.
				if (kind === "box" && t >= 0.62) {
					const k = (t - 0.62) / 0.38;
					const a = smooth(Math.min(1, k * 2));
					const b = smooth(Math.max(0, k * 2 - 1));
					posture(
						V(
							0,
							0.895 + 0.33 - 0.37 * a + 0.04 * b,
							0.55 - 0.31 * a - 0.24 * b,
						),
						0.05 + 0.1 * Math.sin(pi * k),
					);
					for (const [side, s] of sides) {
						const progress = side === "r" ? a : b;
						const clear = smooth(Math.min(1, progress / 0.62));
						const descend = smooth(Math.max(0, (progress - 0.62) / 0.38));
						plant(
							side,
							V(
								s * 0.19,
								0.399 + 0.04 * Math.sin(pi * clear) - 0.33 * descend,
								lerp(0.55, 0, clear),
							),
							V(s * 0.2, 0, 1),
						);
					}
					jumpArms(1 - smooth(k));
					return;
				}
				// Start with a controlled dip, extend/jump, land softly, then return.
				let h = 0,
					z = 0,
					d = 0,
					pitch = 0.05;
				if (t < 0.24) {
					d = 0.7 * smooth(t / 0.24);
				} else if (t < 0.46) {
					const k = (t - 0.24) / 0.22;
					d = 0.7 * (1 - smooth(k));
					h =
						(kind === "box" ? 0.33 : 0) * smooth(k) + 0.245 * Math.sin(pi * k);
					z = kind === "box" ? 0.55 * smooth(k) : 0;
				} else if (t < 0.62) {
					const k = (t - 0.46) / 0.16;
					d = 0.42 * Math.sin(pi * k);
					h = kind === "box" ? 0.33 : 0;
					z = kind === "box" ? 0.55 : 0;
				}
				pitch += 0.32 * d;
				posture(V(0, 0.895 + h - 0.32 * d, z - 0.1 * d), pitch);
				for (const [side, s] of sides) {
					plant(side, V(s * 0.19, 0.069 + h, z), V(s * 0.2, 0, 1));
				}
				const swing =
					t < 0.24
						? -0.55 * smooth(t / 0.24)
						: t < 0.46
							? lerp(-0.55, 1, smooth((t - 0.24) / 0.22))
							: t < 0.62
								? kind === "box"
									? 1
									: 1 - smooth((t - 0.46) / 0.16)
								: 0;
				jumpArms(swing);
			},
		};
	}
	add(
		[
			[165, "pistol"],
			[166, "box"],
			[167, "jump"],
		],
		singleJumpRecipe,
	);

	// The knee is the pivot in both Nordic variants, not the hip. Shin pads
	// and the anchor bar keep the lower leg supported.
	function nordicRecipe(reverse) {
		return {
			setup() {
				box(equipment, [0.65, 0.085, 0.8], [0, 0.0425, -0.18], pad);
				if (!reverse) {
					rod(
						equipment,
						V(-0.34, 0.06, -0.46),
						V(-0.34, 0.27, -0.46),
						0.03,
						steel,
					);
					rod(
						equipment,
						V(0.34, 0.06, -0.46),
						V(0.34, 0.27, -0.46),
						0.03,
						steel,
					);
					rod(
						equipment,
						V(-0.34, 0.19, -0.46),
						V(0.34, 0.19, -0.46),
						0.06,
						pad,
					);
					box(equipment, [0.77, 0.06, 0.18], [0, 0.03, -0.46], dark);
				}
				return cam(V(0, 0.62, 0.01), 0.96, V(3.5, 1.46, 2.65));
			},
			draw(t) {
				const p = cycle(t);
				const pitch = (reverse ? -0.65 : 0.85) * p;
				const lift = V(0, Math.cos(pitch) * 0.407, Math.sin(pitch) * 0.407);
				const hip = V(0, 0.13, 0).add(lift);
				posture(hip, pitch);
				for (const [side, s] of sides)
					directLeg(
						side,
						V(0, -Math.cos(pitch), -Math.sin(pitch)),
						V(0, -0.13, -1),
						0.9,
					);
				freeArms(reverse ? "forward" : "hips");
			},
		};
	}
	add(
		[
			[168, true],
			[209, false],
		],
		nordicRecipe,
	);

	// A bridge rotates the torso about the supported upper-back contact,
	// keeping it on the mat/bench while the pelvis changes height.
	function bridgeRecipe(kind) {
		const onBench = ["thrust", "smith", "machine", "one-bench"].includes(kind);
		const single = kind === "one" || kind === "one-bench";
		let bar,
			kb,
			machineLever,
			machineLinks = [],
			bandParts = [];
		return {
			setup() {
				if (onBench) bench({ y: 0.43, z: -0.72, depth: 0.5, width: 0.48 });
				else floorMat(0.79, 1.75, -0.14);
				if (["bar", "thrust", "smith"].includes(kind)) {
					bar = barbell(1.24, 0.12);
					if (kind === "smith") rack(-0.15, true);
				}
				if (kind === "dumbbell") kb = dumbbell();
				if (kind === "machine") {
					const g = group();
					box(g, [0.85, 0.07, 1.54], [0, 0.035, -0.1], dark);
					for (const s of [-1, 1])
						rod(
							g,
							V(s * 0.39, 0.12, -0.56),
							V(s * 0.39, 0.6, -0.26),
							0.035,
							steel,
						);
					machineLever = group();
					rod(machineLever, V(-0.3, 0, 0), V(0.3, 0, 0), 0.072, pad);
					for (const s of [-1, 1]) {
						machineLinks.push(line(equipment, steel, 0.031));
						rod(
							g,
							V(s * 0.39, 0.6, -0.26),
							V(s * 0.32, 0.6, -0.26),
							0.035,
							steel,
						);
					}
					weightStack(g, [0.52, 0.12, -0.55]);
				}
				if (kind === "band")
					bandParts = Array.from({ length: 12 }, () =>
						line(equipment, bandMat, 0.013),
					);
				return cam(
					V(0, 0.56, -0.14),
					onBench ? 1.04 : 0.91,
					V(3.75, 1.6, 2.05),
				);
			},
			draw(t) {
				const p = cycle(t);
				// Neck contact is fixed; as the torso rises its pelvic end moves upward.
				const support = onBench ? V(0, 0.54, -0.65) : V(0, 0.145, -0.6);
				const angle = onBench
					? lerp(-pi / 2 + 0.54, -pi / 2 - 0.015, p)
					: lerp(-pi / 2, -pi / 2 - 0.49, p);
				reset(angle);
				anchorBody("neck_01", support);
				for (const [side, s] of sides) {
					if (single && side === "r") {
						const hip = worldP("thigh_" + side);
						directLeg(side, V(0, 0.3, 0.82), V(0, 0.2, 1), -0.4, true);
					} else if (kind === "frog") {
						plant(
							side,
							V(s * 0.075, 0.073, 0.12),
							V(s * 0.72, 1, 0),
							0,
							s * 0.45,
						);
					} else {
						plant(side, V(s * 0.17, 0.069, 0.18), V(s * 0.1, 1, 0.05));
					}
				}
				const pelvis = worldP("pelvis");
				if (bar) {
					const c = pelvis.clone().add(V(0, 0.13, 0.04));
					if (kind === "smith") c.z = -0.08;
					bar.position.copy(c);
					for (const [side, s] of sides)
						handAt(
							side,
							c.clone().add(V(s * 0.26, 0, 0)),
							V(0, 0, 1),
							V(s * 0.3, -1, 0),
						);
				} else if (kb) {
					kb.position.copy(pelvis).add(V(0, 0.14, 0.045));
					kb.rotation.y = pi / 2;
					for (const [side, s] of sides)
						handAt(
							side,
							kb.position.clone().add(V(s * 0.055, 0, 0)),
							V(0, 0, 1),
							V(s * 0.25, -1, 0),
						);
				} else if (machineLever) {
					machineLever.position.copy(pelvis).add(V(0, 0.13, 0.02));
					for (const [i, [side, s]] of sides.entries())
						aimLine(
							machineLinks[i],
							V(s * 0.39, 0.6, -0.26),
							machineLever.position.clone().add(V(s * 0.31, 0, 0)),
						);
					for (const [side, s] of sides)
						handAt(
							side,
							machineLever.position.clone().add(V(s * 0.24, 0, 0)),
							V(0, 0, 1),
							V(s * 0.35, -1, 0),
						);
				} else if (onBench) {
					for (const [side, s] of sides)
						arm(side, V(s * 0.1, -0.2, 0.13), V(-s * 0.04, 0, 0.25));
				} else {
					for (const [side, s] of sides) {
						arm(side, V(s * 0.13, -0.07, 0.2), V(0, 0, 0.25));
						handPose(side, V(0, 0, 1));
					}
				}
				if (bandParts.length) {
					const a = worldP("calf_l").lerp(worldP("thigh_l"), 0.18),
						b = worldP("calf_r").lerp(worldP("thigh_r"), 0.18);
					loopAround(a, b, bandParts);
				}
			},
		};
	}
	add(
		[
			[169, "plain"],
			[170, "bar"],
			[171, "dumbbell"],
			[172, "one"],
			[173, "thrust"],
			[174, "smith"],
			[175, "machine"],
			[176, "band"],
			[177, "frog"],
			[178, "one-bench"],
		],
		bridgeRecipe,
	);

	// Standing unilateral hip movement or knee flexion with a low anchor,
	// keeping the trunk stable. Cuffs/links follow the working ankle.
	function standingLegRecipe(kind) {
		const adduct = kind.includes("adduct"),
			abduct = kind.includes("abduct");
		const curl = kind.includes("curl"),
			machine = kind.includes("machine"),
			band = kind.includes("band");
		const cable = !machine && !band;
		let tether, cuff, roller, link;
		const handle = adduct
			? V(0.48, 1.1, 0)
			: abduct
				? V(-0.42, 1.1, 0)
				: V(0.06, 1.09, 0.31);
		const anchor = adduct
			? V(0.74, 0.17, 0)
			: abduct
				? V(-0.65, 0.17, 0)
				: V(0.22, 0.16, 0.58);
		return {
			setup() {
				if (cable) {
					const g = cableStation(anchor.x, anchor.z);
					const handleEnd = handle.clone().sub(V(anchor.x, 0, anchor.z));
					rod(g, V(-0.13, handle.y, 0), V(0.13, handle.y, 0), 0.028, steel);
					rod(g, V(0, handleEnd.y, 0), handleEnd, 0.024, steel);
					rod(
						g,
						handleEnd.clone().add(V(0, -0.08, 0)),
						handleEnd.clone().add(V(0, 0.08, 0)),
						0.023,
						rubber,
					);
				} else {
					const g = group();
					rod(
						g,
						V(anchor.x, 0.07, anchor.z),
						V(anchor.x, 1.19, anchor.z),
						0.034,
						steel,
					);
					box(g, [0.56, 0.06, 0.68], [anchor.x, 0.03, anchor.z], dark);
					if (machine) {
						rod(g, V(anchor.x, handle.y, anchor.z), handle, 0.024, steel);
						rod(
							g,
							handle.clone().add(V(0, -0.08, 0)),
							handle.clone().add(V(0, 0.08, 0)),
							0.023,
							rubber,
						);
						rod(
							g,
							V(anchor.x, 0.46, anchor.z),
							V(0.42, 0.46, 0.4),
							0.036,
							steel,
						);
						weightStack(g, [anchor.x + 0.18, 0.12, anchor.z + 0.16]);
					} else {
						rod(
							g,
							V(anchor.x, 1.1, anchor.z),
							V(anchor.x - signOrZero(anchor.x) * 0.25, 1.1, anchor.z),
							0.024,
							rubber,
						);
					}
				}
				cuff = ankleCuff("l");
				if (machine) {
					roller = rod(equipment, V(-0.095, 0, 0), V(0.095, 0, 0), 0.067, pad);
					link = line(equipment, steel, 0.022);
				} else
					tether = line(
						equipment,
						band ? bandMat : cableMat,
						band ? 0.015 : 0.009,
					);
				return cam(
					V(0, 0.84, 0.12),
					1.16,
					adduct
						? V(-3.2, 1.55, 2.9)
						: abduct
							? V(3.2, 1.55, 2.9)
							: V(3.65, 1.55, -1.6),
				);
			},
			draw(t) {
				const p = cycle(t);
				posture(
					V(-0.08, 0.895, 0),
					machine && !abduct && !adduct && !curl ? 0.12 : 0.025,
				);
				plant("r", V(-0.19, 0.069, 0.025), V(0, 0, 1));
				if (adduct) {
					const angle = lerp(0.32, -0.18, p);
					directLeg(
						"l",
						V(Math.sin(angle), -Math.cos(angle), 0.1),
						V(Math.sin(angle), -Math.cos(angle), 0.1),
					);
				} else if (abduct) {
					const angle = 0.06 + 0.49 * p;
					directLeg(
						"l",
						V(Math.sin(angle), -Math.cos(angle), 0.03),
						V(Math.sin(angle), -Math.cos(angle), 0.03),
					);
				} else if (curl) {
					const a = 0.15 + 1.3 * p;
					directLeg(
						"l",
						V(0.035, -1, -0.055),
						V(0.02, -Math.cos(a), -Math.sin(a)),
						a * 0.55,
					);
				} else {
					const a = 0.07 + 0.49 * p;
					directLeg(
						"l",
						V(0.02, -Math.cos(a), -Math.sin(a)),
						V(0, -Math.cos(a + 0.08), -Math.sin(a + 0.08)),
						a * 0.48,
					);
				}
				const cuffPosition = cuffAt(cuff, "l");
				if (machine) {
					roller.position
						.copy(cuffPosition)
						.add(V(0, 0, curl ? -0.055 : 0.055));
					aimLine(link, V(0.42, 0.46, 0.4), roller.position);
				} else aimLine(tether, anchor, cuffPosition);
				const hand =
					cable || machine
						? handle
						: adduct
							? V(0.48, 1.1, 0)
							: abduct
								? V(-0.42, 1.1, 0)
								: V(0.18, 1.09, 0.43);
				const gripSide = adduct ? "l" : "r";
				handAt(gripSide, hand, V(0, -0.12, 1), V(0, -1, 0), 0.9);
				const armSide = adduct ? "r" : "l";
				arm(
					armSide,
					V(armSide === "l" ? 0.09 : -0.09, -0.22, 0),
					V(0, -1, 0.1),
				);
				grip(armSide, 0.15);
			},
		};
	}
	const signOrZero = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
	add(
		[
			[179, "kick-cable"],
			[180, "kick-machine"],
			[181, "kick-band"],
			[185, "abduct-cable"],
			[186, "abduct-band"],
			[205, "curl-machine"],
			[207, "curl-cable"],
			[272, "adduct-cable"],
			[273, "adduct-band"],
		],
		standingLegRecipe,
	);

	function quadrupedRecipe(mode) {
		return {
			setup() {
				floorMat(0.78, 1.7, 0.15);
				return cam(V(0, 0.47, 0.1), 0.84, V(3.8, 1.45, 2.3));
			},
			draw(t) {
				const p = cycle(t);
				reset(pi / 2);
				anchorBody("pelvis", V(0, 0.475, 0));
				for (const [side, s] of sides) {
					if (side === "l" && mode === "kick") {
						const a = lerp(0, 1.28, p);
						directLeg(
							side,
							V(0.04, -Math.cos(a), -Math.sin(a)),
							V(0, Math.sin(a), -Math.cos(a)),
							0.5 + a * 0.28,
							0,
							true,
						);
					} else if (side === "l") {
						const a = 0.05 + 0.88 * p;
						directLeg(
							side,
							V(Math.sin(a), -Math.cos(a), 0),
							V(0, 0, -1),
							0.85,
							0,
							true,
						);
					} else {
						const hip = worldP("thigh_" + side);
						const knee = V(hip.x, 0.075, hip.z + 0.025);
						orient("thigh_" + side, knee.sub(hip));
						orient("calf_" + side, V(0, -0.045, -1));
						setWorldQ(
							"foot_" + side,
							Q()
								.setFromAxisAngle(axisX, 2.8)
								.multiply(rest.get("foot_" + side).worldQ),
						);
					}
					const shoulder = worldP("upperarm_" + side);
					const wrist = V(shoulder.x + s * 0.01, 0.05, shoulder.z + 0.025);
					armTo(side, wrist, V(s * 0.08, 0, -1), V(0, 0, 1));
					handPose(side, V(0, 0, 1));
					grip(side, 0);
				}
			},
		};
	}
	add(
		[
			[182, "kick"],
			[183, "hydrant"],
		],
		quadrupedRecipe,
	);

	function seatedHipRecipe(adduct) {
		let pads = [],
			arms = [],
			footrests = [];
		return {
			setup() {
				bench({ y: 0.5, z: -0.11, width: 0.41, depth: 0.48, back: true });
				const g = frame(0.58, 0, -0.23, 1.48, 0.32);
				weightStack(g);
				box(equipment, [0.83, 0.07, 0.91], [0, 0.035, 0.12], dark);
				for (const [side, s] of sides) {
					pads.push(box(equipment, [0.095, 0.24, 0.24], [0, 0, 0], pad));
					arms.push(line(equipment, steel, 0.029));
					footrests.push(
						box(equipment, [0.18, 0.055, 0.24], [0, 0.1, 0], dark),
					);
				}
				return cam(V(0, 0.76, 0.09), 1.08, V(1.7, 1.75, 3.7));
			},
			draw(t) {
				const p = cycle(t);
				const a = adduct ? lerp(0.66, 0.18, p) : lerp(0.1, 0.66, p);
				posture(V(0, 0.615, -0.12), -0.08);
				for (const [i, [side, s]] of sides.entries()) {
					directLeg(
						side,
						V(s * Math.sin(a), 0, Math.cos(a)),
						V(s * 0.06, -1, 0.03),
						0,
						s * 0.2,
					);
					const knee = worldP("calf_" + side);
					const hip = worldP("thigh_" + side);
					pads[i].position
						.copy(knee)
						.lerp(hip, 0.18)
						.add(V(s * (adduct ? -0.12 : 0.12), 0.015, 0));
					pads[i].rotation.y = -s * a;
					const ankle = worldP("foot_" + side);
					footrests[i].position.set(ankle.x, ankle.y - 0.097, ankle.z + 0.055);
					aimLine(
						arms[i],
						V(s * 0.16, 0.16, -0.08),
						pads[i].position.clone().add(V(0, -0.11, 0)),
					);
					handAt(
						side,
						V(s * 0.23, 0.57, -0.08),
						V(0, -1, 0.2),
						V(s * 0.4, -0.4, 0),
						0.3,
					);
				}
			},
		};
	}
	add(
		[
			[184, false],
			[271, true],
		],
		seatedHipRecipe,
	);

	// Side-lying abduction/adduction and clamshell. Root is rotated onto the
	// right side, so the left leg is uppermost in world space.
	function sideLyingRecipe(kind) {
		let bandParts = [];
		return {
			setup() {
				box(equipment, [1.85, 0.015, 0.78], [0, 0.0075, 0], accent);
				if (kind === "clam")
					bandParts = Array.from({ length: 12 }, () =>
						line(equipment, bandMat, 0.012),
					);
				return cam(V(0.08, 0.28, 0), 0.98, V(1.6, 2.65, 3.5));
			},
			draw(t) {
				const p = cycle(t);
				reset();
				holder.rotation.set(0, 0, pi / 2);
				update();
				anchorBody("pelvis", V(0, 0.19, 0));
				if (kind === "adduct") {
					const a = 0.34 * p;
					directLeg(
						"r",
						V(Math.cos(a), Math.sin(a), 0),
						V(Math.cos(a), Math.sin(a), 0),
						0,
						0,
						true,
					);
					directLeg("l", V(0.63, 0, 0.77), V(0.03, -0.58, -0.81), 0, 0, true);
				} else if (kind === "clam") {
					directLeg("r", V(0.74, 0, 0.67), V(0.75, 0, -0.66), 0, 0, true);
					const angle = 0.65 * p;
					directLeg(
						"l",
						V(0.74, Math.sin(angle), 0.66 * Math.cos(angle)),
						V(0.66, -0.65 * Math.sin(angle), -0.65 * Math.cos(angle)),
						0,
						0,
						true,
					);
					loopAround(
						worldP("calf_l").lerp(worldP("thigh_l"), 0.18),
						worldP("calf_r").lerp(worldP("thigh_r"), 0.18),
						bandParts,
					);
				} else {
					const angle = 0.04 + 0.62 * p;
					directLeg("r", V(1, 0, 0), V(1, -0.035, 0), 0, 0, true);
					directLeg(
						"l",
						V(Math.cos(angle), Math.sin(angle), 0),
						V(Math.cos(angle), Math.sin(angle), 0),
						0,
						0,
						true,
					);
				}
				// Bottom arm supports head, upper hand steadies the torso.
				arm("r", V(-0.7, -0.1, 0.45), V(-0.2, 0.4, -0.7));
				handAt("l", V(-0.18, 0.08, 0.31), V(0, 0, 1), V(0, -0.2, 1), 0.1);
			},
		};
	}
	add(
		[
			[187, "raise"],
			[188, "clam"],
			[274, "adduct"],
		],
		sideLyingRecipe,
	);

	function lateralBand() {
		let bandParts;
		return {
			setup() {
				bandParts = Array.from({ length: 12 }, () =>
					line(equipment, bandMat, 0.013),
				);
				return cam(V(0, 0.77, 0), 1.05, V(1.5, 1.65, 3.7));
			},
			draw(t) {
				const phase = Math.min(3, Math.floor(t * 4)),
					k = smooth(t * 4 - phase);
				const left = phase === 0 ? 0.3 * k : phase === 3 ? 0.3 * (1 - k) : 0.3;
				const right =
					phase === 0 || phase === 3
						? 0
						: phase === 1
							? 0.3 * k
							: 0.3 * (1 - k);
				const moving = phase === 0 || phase === 3 ? "l" : "r";
				posture(
					V(
						(left + right) / 2 +
							(moving === "l" ? -0.04 : 0.04) * Math.sin(pi * k),
						0.74,
						-0.06,
					),
					0.2,
				);
				for (const [side, s] of sides) {
					const outward = side === "l" ? left : right;
					plant(
						side,
						V(
							s * 0.2 + outward,
							0.069 + (side === moving ? 0.09 * Math.sin(pi * k) : 0),
							0.02,
						),
						V(s * 0.3, 0, 1),
					);
				}
				freeArms();
				loopAround(
					worldP("calf_l").lerp(worldP("thigh_l"), 0.18),
					worldP("calf_r").lerp(worldP("thigh_r"), 0.18),
					bandParts,
				);
			},
		};
	}
	clips[189] = lateralBand();

	// Hinge recipes: posterior hip travel with a long, neutral torso. For
	// unilateral RDLs the free leg extends backward as the torso tips forward.
	function hingeRecipe(kind) {
		const barKind = [
			"barbell",
			"smith",
			"straight",
			"goodmorning",
			"sumo",
		].includes(kind);
		const single = ["single-dumbbell", "single-kettlebell"].includes(kind);
		const good = kind === "goodmorning" || kind === "good-band";
		let bar,
			load = [],
			kb,
			tether,
			bandLines = [];
		return {
			setup() {
				if (barKind) {
					bar = barbell(1.35, kind === "sumo" ? 0.17 : 0.14);
					if (kind === "smith") rack(0.22, true);
				}
				if (
					[
						"dumbbell",
						"single-dumbbell",
						"kettlebells",
						"single-kettlebell",
					].includes(kind)
				) {
					const k = kind.includes("kettlebell") ? "kettlebells" : "dumbbell";
					load = single
						? [k === "dumbbell" ? dumbbell() : kettlebell()]
						: sideLoad(k);
				}
				if (kind === "swing") kb = kettlebell();
				if (kind === "pullthrough") {
					cableStation(0, -0.84);
					tether = line(equipment, cableMat, 0.01);
				}
				if (kind === "good-band")
					bandLines = sides.map(() => line(equipment, bandMat, 0.016));
				return cam(V(0, 0.78, 0), barKind ? 1.12 : 1.02, V(3.6, 1.45, 2.4));
			},
			draw(t) {
				const p = cycle(t);
				let hipY =
					0.895 - (kind === "sumo" ? 0.43 : kind === "swing" ? 0.13 : 0.1) * p;
				let hipZ = -0.02 - 0.17 * p;
				let pitch =
					0.035 +
					(kind === "sumo" ? 0.9 : kind === "straight" ? 0.96 : 0.91) * p;
				if (kind === "swing") pitch = 0.035 + 0.83 * p;
				posture(V(single ? -0.1 : 0, hipY, hipZ), pitch);
				if (kind === "sumo")
					fitPlantedFeet(
						sides.map(([side, s]) => [side, V(s * 0.36, 0.069, 0.04)]),
					);
				for (const [side, s] of sides) {
					if (single && side === "l") {
						directLeg(
							side,
							V(0.035, -Math.cos(0.1 + pitch), -Math.sin(0.1 + pitch)),
							V(0.02, -Math.cos(pitch), -Math.sin(pitch)),
							pitch * 0.65,
						);
					} else
						plant(
							side,
							V(s * (kind === "sumo" ? 0.36 : 0.19), 0.069, 0.04),
							V(s * (kind === "sumo" ? 0.65 : 0.11), 0, 1),
							0,
							s * (kind === "sumo" ? 0.39 : 0.08),
						);
				}
				if (bar && good) {
					barAt(bar, worldP("neck_01").add(V(0, -0.11, -0.07)), 0.36, "back");
				} else if (kind === "good-band") {
					const center = worldP("neck_01").add(V(0, -0.12, -0.08));
					for (const [i, [side, s]] of sides.entries()) {
						const h = center.clone().add(V(s * 0.25, 0, 0));
						handAt(side, h, V(0, 0, -1), V(s * 0.3, -1, -0.5));
						aimLine(bandLines[i], V(s * 0.19, 0.015, 0.04), h);
					}
				} else if (bar) {
					const shoulder = worldP("upperarm_l").lerp(worldP("upperarm_r"), 0.5);
					const span = kind === "sumo" ? 0.16 : 0.3;
					const center = V(
						0,
						kind === "sumo"
							? Math.max(0.18, shoulder.y - 0.54)
							: Math.max(0.19, shoulder.y - 0.44),
						kind === "smith"
							? 0.28
							: kind === "sumo"
								? 0.15
								: shoulder.z + 0.06,
					);
					if (kind === "sumo") {
						bar.position.copy(center);
						for (const [side, s] of sides)
							handAt(
								side,
								center.clone().add(V(s * span, 0, 0)),
								V(0, -1, 0.16),
								V(s * 0.2, -1, 0),
								0.9,
							);
					} else barAt(bar, center, span);
				} else if (kb) {
					// At full extension the swing reaches chest height; at the hip
					// hinge the bell travels behind the thighs between the legs.
					const center =
						kind === "swing"
							? V(0, lerp(1.26, 0.49, p), lerp(0.54, -0.22, p))
							: V(0, 0.61, 0.24);
					for (const [side, s] of sides)
						handAt(
							side,
							center.clone().add(V(s * 0.048, 0, 0)),
							V(0, 0, 1),
							V(s * 0.3, -1, 0),
						);
					kb.position.copy(
						bones
							.get("hand_l")
							.localToWorld(V(0, 0.105, 0.022))
							.lerp(bones.get("hand_r").localToWorld(V(0, 0.105, 0.022)), 0.5),
					);
					kb.rotation.x = 0.65 * (1 - p);
				} else if (tether) {
					const center = V(0, 0.77 - 0.3 * p, 0.22 - 0.4 * p);
					for (const [side, s] of sides)
						handAt(
							side,
							center.clone().add(V(s * 0.06, 0, 0)),
							V(0, 0, 1),
							V(s * 0.35, -1, 0),
						);
					aimLine(tether, V(0, 0.15, -0.76), center);
				} else {
					for (const [side, s] of sides) {
						arm(side, V(s * 0.055, -1, 0.025), V(0, -1, 0.025));
						handPose(side, V(0, -1, 0.025));
						grip(side, 0.8);
					}
					if (single) handGear(load[0], "l", kind.includes("kettlebell"));
					else
						placeSide(
							load,
							kind === "kettlebells" ? "kettlebells" : "dumbbell",
						);
				}
			},
		};
	}
	add(
		[
			[192, "swing"],
			[193, "pullthrough"],
			[194, "barbell"],
			[195, "dumbbell"],
			[196, "kettlebells"],
			[197, "smith"],
			[198, "straight"],
			[199, "single-dumbbell"],
			[200, "single-kettlebell"],
			[201, "goodmorning"],
			[202, "good-band"],
			[279, "sumo"],
		],
		hingeRecipe,
	);

	function proneCurlRecipe(kind) {
		const one = kind === "one",
			band = kind === "band";
		let rollers = [],
			links = [],
			tethers = [];
		return {
			setup() {
				bench({ y: 0.49, z: 0.07, depth: 0.92, width: 0.39 });
				for (const [side, s] of sides) {
					rod(
						equipment,
						V(s * 0.19, 0.46, 0.45),
						V(s * 0.22, 0.53, 0.58),
						0.02,
						steel,
					);
					rod(
						equipment,
						V(s * 0.22, 0.53, 0.58),
						V(s * 0.22, 0.53, 0.7),
						0.022,
						rubber,
					);
				}
				if (band) {
					const g = group();
					box(g, [0.53, 0.065, 0.25], [0, 0.033, -1.2], dark);
					rod(g, V(0, 0.06, -1.2), V(0, 0.26, -1.2), 0.029, steel);
					tethers = sides.map(() => line(equipment, bandMat, 0.014));
				} else {
					const g = frame(0.59, 0, -0.25, 1.26, 0.32);
					weightStack(g, [0, 0.08, 0]);
					for (const [side, s] of sides) {
						rollers.push(
							rod(equipment, V(-0.1, 0, 0), V(0.1, 0, 0), 0.066, pad),
						);
						links.push(line(equipment, steel, 0.027));
						rod(
							equipment,
							V(s * 0.24, 0.12, -0.4),
							V(s * 0.24, 0.65, -0.36),
							0.028,
							steel,
						);
					}
				}
				return cam(V(0, 0.65, 0.08), 1.13, V(3.5, 1.55, 2.7));
			},
			draw(t) {
				const p = cycle(t);
				reset(pi / 2);
				anchorBody("pelvis", V(0, 0.625, 0.05));
				for (const [i, [side, s]] of sides.entries()) {
					const angle = 0.07 + 1.25 * p * (one && i === 1 ? 0 : 1);
					directLeg(
						side,
						V(0, 0, -1),
						V(0, Math.sin(angle), -Math.cos(angle)),
						pi / 2 - angle,
						0,
					);
					const ankle = worldP("foot_" + side),
						knee = worldP("calf_" + side);
					const roller = ankle
						.clone()
						.lerp(knee, 0.12)
						.add(V(0, 0.05, 0));
					if (band)
						aimLine(
							tethers[i],
							V(s * 0.15, 0.18, -1.2),
							ankle.clone().lerp(knee, 0.1),
						);
					else {
						rollers[i].position.copy(roller);
						aimLine(
							links[i],
							knee.clone().add(V(s * 0.12, 0, 0)),
							roller.clone().add(V(s * 0.12, 0, 0)),
						);
					}
					handAt(side, V(s * 0.22, 0.53, 0.62), V(0, 0, 1), V(s * 0.3, -1, 0));
				}
			},
		};
	}
	add(
		[
			[203, "both"],
			[206, "one"],
			[208, "band"],
		],
		proneCurlRecipe,
	);

	function slidingRecipe(walk) {
		let sliders = [];
		return {
			setup() {
				floorMat(0.75, 1.2, -0.4);
				if (!walk)
					sliders = sides.map(() =>
						box(equipment, [0.17, 0.025, 0.19], [0, 0.013, 0], dark),
					);
				return cam(V(0, 0.46, 0.01), 0.96, V(3.7, 1.6, 2.1));
			},
			draw(t) {
				const p = cycle(t);
				const phase = Math.min(7, Math.floor(t * 8)),
					k = smooth(t * 8 - phase);
				const slots = [
					[0, 0],
					[1, 0],
					[1, 1],
					[2, 1],
					[2, 2],
					[1, 2],
					[1, 1],
					[0, 1],
					[0, 0],
				];
				const stride = walk
					? lerp(
							slots[phase][0] + slots[phase][1],
							slots[phase + 1][0] + slots[phase + 1][1],
							k,
						) / 4
					: 1;
				reset(-pi / 2 - (walk ? lerp(0.45, 0.12, stride) : 0.4));
				anchorBody("neck_01", V(0, 0.14, -0.62));
				for (const [i, [side, s]] of sides.entries()) {
					const index = walk
						? lerp(slots[phase][i], slots[phase + 1][i], k)
						: 0;
					const lifted =
						walk && slots[phase][i] !== slots[phase + 1][i]
							? 0.075 * Math.sin(pi * k)
							: 0;
					const ankle = V(
						s * 0.19,
						walk ? 0.073 + lifted : 0.092,
						walk ? 0.12 + 0.23 * index : lerp(0.7, 0.1, p),
					);
					plant(side, ankle, V(s * 0.06, 1, 0));
					if (sliders[i])
						sliders[i].position.set(ankle.x, 0.013, ankle.z + 0.065);
					arm(side, V(s * 0.1, -0.055, 0.22), V(0, 0, 1));
					handPose(side, V(0, 0, 1));
				}
			},
		};
	}
	add(
		[
			[210, false],
			[211, true],
		],
		slidingRecipe,
	);

	function hyperRecipe(machine) {
		const pitch = machine ? pi / 2 : 1.03;
		return {
			setup() {
				const g = group();
				box(g, [0.74, 0.08, 1.1], [0, 0.04, -0.1], dark);
				for (const s of [-1, 1]) {
					rod(
						g,
						V(s * 0.26, 0.06, -0.54),
						V(s * 0.18, 0.73, 0.1),
						0.035,
						steel,
					);
					rod(
						g,
						V(s * 0.27, 0.1, -0.53),
						V(s * 0.27, 0.35, -0.53),
						0.026,
						steel,
					);
				}
				const restPad = box(
					g,
					[0.4, 0.13, 0.4],
					[0, 0.72, machine ? -0.12 : 0.04],
					pad,
				);
				restPad.rotation.x = machine ? 0 : -0.35;
				rod(g, V(-0.25, 0.35, -0.51), V(0.25, 0.35, -0.51), 0.07, pad);
				if (machine) {
					box(g, [0.38, 0.1, 0.41], [0, 0.69, -0.43], pad);
					rod(g, V(-0.25, 0.86, -0.44), V(0.25, 0.86, -0.44), 0.07, pad);
				}
				return cam(V(0, 0.64, 0.03), 1.06, V(3.5, 1.6, 2.5));
			},
			draw(t) {
				const p = cycle(t);
				if (machine) {
					// GHR: shins and knees are fixed; the trunk and thighs rotate together around the knees.
					const a = lerp(pi / 2, 0.19, p);
					posture(V(0, 0.835 + 0.407 * Math.cos(a), 0.407 * Math.sin(a)), a);
					for (const [side, s] of sides) {
						directLeg(side, V(0, -Math.cos(a), -Math.sin(a)), V(0, 0, -1), 2.6);
						const chest = worldP("spine_03");
						handAt(
							side,
							chest.clone().add(V(-s * 0.08, 0.025, 0.1)),
							V(0, 0.3, 0.8),
							V(s * 0.5, -1, 0),
							0.25,
						);
					}
					return;
				}
				reset(pitch + 0.54 * p);
				anchorBody("pelvis", V(0, 0.83, 0.06));
				for (const [side, s] of sides) {
					if (machine) directLeg(side, V(0, 0, -1), V(0, -0.13, -1), pi / 2);
					else plant(side, V(s * 0.17, 0.33, -0.58), V(0, -1, 0.2), 0.55);
					arm(side, V(s * 0.1, -0.11, 0.15), V(-s * 0.08, 0.2, 0.12));
					grip(side, 0.15);
				}
			},
		};
	}
	add(
		[
			[212, false],
			[213, true],
		],
		hyperRecipe,
	);

	// Calf raises preserve contact under the ball of the foot; the heel and
	// the body rise from ankle plantar flexion, not a knee squat.
	function calfRecipe(kind) {
		const seated = ["seated-machine", "seated-bar", "seated-dumbbell"].includes(
			kind,
		);
		const one = kind === "one" || kind === "one-dumbbell";
		let load = [],
			bar,
			lever,
			bands = [];
		return {
			setup() {
				if (seated) bench({ y: 0.51, z: -0.12, width: 0.42, depth: 0.42 });
				if (kind === "seated-band") {
					box(equipment, [0.63, 0.02, 1.85], [0, 0.01, 0.16], accent);
					bands = [
						line(equipment, bandMat, 0.014),
						line(equipment, bandMat, 0.014),
					];
				} else {
					box(equipment, [0.64, 0.12, 0.26], [0, 0.06, 0.15], dark);
				}
				if (["bar", "smith", "seated-bar"].includes(kind))
					bar = barbell(1.3, 0.13);
				if (kind === "smith") rack(-0.12, true);
				if (["dumbbell", "one-dumbbell", "seated-dumbbell"].includes(kind))
					load = one ? [dumbbell()] : sideLoad("dumbbell");
				if (kind === "kettlebells") load = sideLoad("kettlebells");
				if (kind === "machine" || kind === "seated-machine") {
					const g = frame(
						0.49,
						0,
						-0.18,
						kind === "machine" ? 1.86 : 1.18,
						0.36,
					);
					weightStack(g);
					lever = group();
					rod(lever, V(-0.27, 0, 0), V(0.27, 0, 0), 0.049, pad);
					rod(lever, V(0.25, 0, 0), V(0.56, 0, -0.2), 0.026, steel);
					if (kind === "machine") {
						box(lever, [0.17, 0.1, 0.24], [-0.15, 0, -0.03], pad);
						box(lever, [0.17, 0.1, 0.24], [0.15, 0, -0.03], pad);
					}
				}
				if (kind === "incline" || kind === "one" || kind === "one-dumbbell") {
					const g = group();
					rod(g, V(-0.38, 0.05, 0.55), V(-0.38, 1.04, 0.55), 0.027, steel);
					rod(g, V(0.38, 0.05, 0.55), V(0.38, 1.04, 0.55), 0.027, steel);
					rod(g, V(-0.38, 1.04, 0.55), V(0.38, 1.04, 0.55), 0.028, rubber);
					box(g, [0.86, 0.06, 0.4], [0, 0.03, 0.55], dark);
				}
				if (kind === "band")
					bands = sides.map(() => line(equipment, bandMat, 0.017));
				return cam(
					V(0, 0.92, 0),
					kind === "smith" || kind === "machine" ? 1.23 : 1.08,
					V(3.65, 1.35, 2.55),
				);
			},
			draw(t) {
				const p = cycle(t);
				const angle = 0.6 * p;
				const rise = 0.14 * Math.sin(angle);
				const footZ = 0.085 - 0.14 * (1 - Math.cos(angle));
				if (kind === "seated-band") {
					posture(V(0, 0.17, -0.65), -0.12);
					directLeg("l", V(0, -0.1, 1), V(0, 0, 1), -pi / 2 + angle);
					directLeg("r", V(0.03, -0.24, 0.95), V(0, 0, 1), -pi / 2);
					const toe = worldP("foot_l").add(V(0, 0.08, 0.045));
					for (const [i, [side, s]] of sides.entries()) {
						const h = V(s * 0.13, 0.79, -0.2);
						handAt(side, h, V(0, 0, 1), V(s * 0.2, -1, 0));
						aimLine(bands[i], h, toe);
					}
					return;
				}
				if (seated) {
					posture(V(0, 0.625, -0.12), -0.04);
					for (const [side, s] of sides) {
						directLeg(side, V(0, rise * 0.75, 1), V(0, -1, 0.1), angle);
						// IK fixes the heel elevation while the thigh is held by the pad.
						plant(side, V(s * 0.18, 0.188 + rise, 0.29), V(0, 0.02, 1), angle);
					}
					const knee = worldP("calf_l").lerp(worldP("calf_r"), 0.5);
					if (bar) {
						bar.position.copy(knee).add(V(0, 0.1, -0.07));
						for (const [side, s] of sides)
							handAt(
								side,
								bar.position.clone().add(V(s * 0.22, 0, 0)),
								V(0, -1, 0),
								V(s * 0.25, -1, 0),
							);
					} else if (load.length) {
						for (const [i, [side, s]] of sides.entries()) {
							const pos = worldP("calf_" + side).add(V(0, 0.12, -0.12));
							load[i].position.copy(pos);
							load[i].rotation.y = pi / 2;
							handAt(side, pos, V(0, -1, 0.05), V(s * 0.3, -1, 0));
						}
					} else if (lever) {
						lever.position.copy(knee).add(V(0, 0.1, -0.09));
						freeArms("hips");
					}
					return;
				}
				posture(
					V(
						one ? -0.075 : 0,
						0.895 + 0.12 + rise - (kind === "incline" ? 0.1 : 0),
						kind === "incline" ? -0.08 : 0,
					),
					kind === "incline" ? 1.02 : 0.025,
				);
				for (const [side, s] of sides) {
					if (one && side === "l")
						directLeg(side, V(0.02, -1, -0.1), V(0, -0.48, -0.87), 0.75);
					else
						plant(
							side,
							V(s * 0.19, 0.189 + rise, footZ),
							V(s * 0.1, 0, 1),
							angle,
						);
				}
				if (bar)
					barAt(bar, worldP("neck_01").add(V(0, -0.11, -0.08)), 0.37, "back");
				else if (load.length) {
					freeArms("down");
					if (one) {
						handGear(load[0], "l");
						handAt("r", V(-0.28, 1.04, 0.55), V(0, 0, 1), V(0, -1, 0));
					} else
						placeSide(
							load,
							kind === "kettlebells" ? "kettlebells" : "dumbbell",
						);
				} else if (lever) {
					lever.position.copy(worldP("neck_01")).add(V(0, -0.12, -0.045));
					for (const [side, s] of sides)
						handAt(
							side,
							lever.position.clone().add(V(s * 0.24, -0.13, 0.1)),
							V(0, 1, 0),
							V(s * 0.3, -1, 0),
						);
				} else if (kind === "incline" || one) {
					for (const [side, s] of sides)
						handAt(
							side,
							V(s * 0.27, 1.04, 0.55),
							V(0, 0, 1),
							V(s * 0.2, -1, 0),
						);
				} else if (kind === "band") {
					for (const [i, [side, s]] of sides.entries()) {
						const h = worldP("upperarm_" + side).add(V(s * 0.04, 0.01, 0.05));
						handAt(side, h, V(0, 1, 0), V(s * 0.4, -1, 0));
						aimLine(bands[i], V(s * 0.19, 0.13, 0.15), h);
					}
				} else freeArms("hips");
			},
		};
	}
	add(
		[
			[214, "body"],
			[215, "one"],
			[216, "bar"],
			[217, "dumbbell"],
			[218, "one-dumbbell"],
			[219, "kettlebells"],
			[220, "smith"],
			[221, "machine"],
			[222, "seated-machine"],
			[223, "seated-bar"],
			[224, "seated-dumbbell"],
			[226, "incline"],
			[227, "seated-band"],
			[228, "band"],
		],
		calfRecipe,
	);

	function copenhagenRecipe(dynamic) {
		return {
			setup() {
				const g = group(V(0.43, 0, -0.12));
				box(g, [0.46, 0.09, 0.28], [0, 0.515, 0], pad);
				for (const x of [-0.17, 0.17]) {
					box(g, [0.065, 0.47, 0.065], [x, 0.235, -0.075], steel);
					box(g, [0.12, 0.05, 0.54], [x, 0.025, -0.075], dark);
				}
				box(equipment, [1.4, 0.018, 0.75], [-0.45, 0.009, 0], accent);
				return cam(V(-0.1, 0.48, 0.04), 1.02, V(1.5, 2.0, 3.6));
			},
			draw(t) {
				const p = cycle(t);
				reset();
				holder.rotation.set(
					0,
					0,
					pi / 2 +
						(dynamic ? 0.08 - 0.28 * p : 0.08 + 0.012 * Math.sin(2 * pi * t)),
				);
				update();
				anchorBody("upperarm_r", V(-0.42, 0.3, 0));
				// Upper knee on bench, lower leg held beneath it.
				directLeg(
					"l",
					V(0.43, 0.64, -0.1).sub(worldP("thigh_l")),
					V(0, 0.12, -1),
					0,
					0,
					true,
				);
				directLeg("r", V(1, 0.02, 0.42), V(1, 0.08, 0.38), 0, 0, true);
				// Right upper arm vertical towards elbow, forearm resting on the mat.
				arm("r", V(0, -1, 0), V(0, 0, 1));
				handPose("r", V(0, 0, 1));
				arm("l", V(0.4, -0.4, 0.5), V(0.8, -0.3, -0.12));
				grip("l", 0.3);
			},
		};
	}
	add(
		[
			[275, false],
			[276, true],
		],
		copenhagenRecipe,
	);

	function cossackRecipe() {
		return {
			setup() {
				return cam(V(0.04, 0.75, 0), 1.07, V(1.75, 1.65, 3.6));
			},
			draw(t) {
				const p = cycle(t);
				// Broad stance with a lateral shift, one leg remaining long.
				posture(
					V(0.27 * p, 0.89 - 0.35 * p, -0.02 - 0.12 * p),
					0.03 + 0.28 * p,
				);
				fitPlantedFeet([
					["l", V(0.43, 0.069, 0.05)],
					["r", V(-0.43, 0.069, 0.05)],
				]);
				plant("l", V(0.43, 0.069, 0.05), V(0.52, 0, 1), 0, 0.32);
				plant("r", V(-0.43, 0.069, 0.05), V(-0.52, 0, 1), 0, -0.32);
				freeArms();
			},
		};
	}
	clips[277] = cossackRecipe();

	return clips;
}
