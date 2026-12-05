// Original upper-body motion families. The numeric identifiers are the stable
// order in 00006_exercise_catalog.sql, not labels or fuzzy name matches.
export function createUpper(ctx) {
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
		orient,
		tiltPelvis,
		legs,
		arm,
		armTo,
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
	const entries = {};
	const sides = [
		["l", 1],
		["r", -1],
	];
	const pi = Math.PI;
	const cycle = (t) => (1 - Math.cos(2 * pi * t)) / 2;
	const mixed = (a, b, t) => a + (b - a) * t;
	const between = (a, b, t) => a.clone().lerp(b, t);
	const normal = (pitch) => V(0, 0, 1).applyAxisAngle(axisX, pitch);
	const axis = (pitch) => V(0, 1, 0).applyAxisAngle(axisX, pitch);
	const camera = (
		target = V(0, 0.92, 0),
		half = 1.08,
		from = V(3.2, 1.6, 3.3),
	) => ({ target, half, from });
	const strap = mat("#248d83", 0.87);
	const cableMat = mat("#424d50", 0.6);
	const weightMat = mat("#303b3c", 0.72);
	function register(ids, factory) {
		for (const [id, options] of ids) entries[id] = factory(options || {});
	}
	function addGroup() {
		const group = new T.Group();
		equipment.add(group);
		return group;
	}
	function block(group, size, p, material = dark) {
		return box(group, size, p.toArray(), material);
	}
	function post(x, y, z, height) {
		block(equipment, [0.075, height, 0.075], V(x, y + height / 2, z), steel);
		block(equipment, [0.42, 0.065, 0.35], V(x, y + 0.0325, z), dark);
	}
	function link(material = cableMat, radius = 0.012) {
		const mesh = new T.Mesh(
			new T.CylinderGeometry(radius, radius, 1, 10),
			material,
		);
		mesh.castShadow = true;
		mesh.scale.y = 0.001;
		equipment.add(mesh);
		return {
			set(a, b) {
				const delta = b.clone().sub(a);
				mesh.position.copy(a).add(b).multiplyScalar(0.5);
				mesh.scale.y = Math.max(0.001, delta.length());
				if (delta.lengthSq() > 0.000001)
					mesh.quaternion.setFromUnitVectors(axisY, delta.normalize());
			},
		};
	}
	function stack(x, z, height = 1.9) {
		post(x - 0.15, 0, z, height);
		post(x + 0.15, 0, z, height);
		block(equipment, [0.4, 0.07, 0.44], V(x, 0.036, z), dark);
		block(equipment, [0.39, 0.09, 0.4], V(x, height - 0.04, z), dark);
		const weights = addGroup();
		for (let n = 0; n < 7; n++)
			block(weights, [0.23, 0.045, 0.3], V(0, 0.1 + n * 0.048, 0), weightMat);
		weights.position.set(x, 0, z);
		return weights;
	}
	function rails(x = 0.7, z = 0.3, height = 2.1, guided = false) {
		for (const s of [-1, 1]) {
			post(s * x, 0, z, height);
			if (guided)
				rod(
					equipment,
					V(s * x, 0.3, z + 0.045),
					V(s * x, height - 0.05, z + 0.045),
					0.017,
					steel,
				);
			block(
				equipment,
				[0.18, 0.04, 0.1],
				V(s * x, height * 0.62, z + 0.06),
				dark,
			);
		}
		rod(equipment, V(-x, height, z), V(x, height, z), 0.027, steel);
	}
	function barbell(span = 0.84, trap = false) {
		const g = addGroup();
		if (trap) {
			// Hexagonal bar around the athlete, with neutral-grip handles.
			const points = [
				V(-0.42, 0, -0.3),
				V(0.42, 0, -0.3),
				V(0.58, 0, 0),
				V(0.42, 0, 0.3),
				V(-0.42, 0, 0.3),
				V(-0.58, 0, 0),
			];
			for (let i = 0; i < points.length; i++)
				rod(g, points[i], points[(i + 1) % points.length], 0.023, steel);
			for (const s of [-1, 1])
				rod(g, V(s * 0.29, 0.05, -0.13), V(s * 0.29, 0.05, 0.13), 0.025, steel);
		} else rod(g, V(-span, 0, 0), V(span, 0, 0), 0.019, steel);
		for (const s of [-1, 1]) {
			const edge = trap ? 0.67 : span - 0.15;
			rod(g, V(s * edge, 0, 0), V(s * (edge + 0.08), 0, 0), 0.13, rubber, 32);
			rod(
				g,
				V(s * (edge + 0.085), 0, 0),
				V(s * (edge + 0.11), 0, 0),
				0.043,
				steel,
			);
		}
		return g;
	}
	function kettlebell() {
		const g = addGroup();
		const ball = new T.Mesh(new T.SphereGeometry(0.075, 20, 16), dark);
		ball.scale.set(1, 1.05, 0.93);
		ball.position.set(0, -0.12, 0);
		ball.castShadow = true;
		g.add(ball);
		rod(g, V(-0.045, -0.085, 0), V(-0.048, 0, 0), 0.014, steel);
		rod(g, V(0.045, -0.085, 0), V(0.048, 0, 0), 0.014, steel);
		rod(g, V(-0.048, 0, 0), V(0.048, 0, 0), 0.017, steel);
		return g;
	}
	function handle() {
		const g = addGroup();
		rod(g, V(-0.065, 0, 0), V(0.065, 0, 0), 0.018, rubber);
		for (const s of [-1, 1])
			rod(g, V(s * 0.062, 0, 0), V(0, 0.075, 0), 0.009, steel);
		return g;
	}
	// With a wrist target and an explicit handle axis the hands and the
	// equipment follow the same world-space grip instead of drifting apart.
	function handFrame(direction, xAxis = V(1, 0, 0)) {
		const y = direction.clone().normalize();
		let x = xAxis.clone().addScaledVector(y, -xAxis.dot(y));
		if (x.lengthSq() < 0.0001) x = V(0, 0, 1).addScaledVector(y, -y.z);
		if (x.lengthSq() < 0.0001) x = V(0, 1, 0).addScaledVector(y, -y.y);
		x.normalize();
		return Q().setFromRotationMatrix(
			new T.Matrix4().makeBasis(x, y, x.clone().cross(y)),
		);
	}
	const palmOffset = V(0, 0.106, 0.026);
	function heldPoint(side) {
		return bones.get("hand_" + side).localToWorld(palmOffset.clone());
	}
	function reach(
		side,
		target,
		pole,
		direction = V(0, 1, 0),
		xAxis = V(1, 0, 0),
		closed = 0.8,
	) {
		const frame = handFrame(direction, xAxis);
		const wrist = target.clone().sub(palmOffset.clone().applyQuaternion(frame));
		armTo(side, wrist, pole, direction);
		setWorldQ("hand_" + side, frame);
		if (closed) grip(side, closed);
	}
	function handProp(prop, side) {
		if (!prop) return;
		prop.position.copy(heldPoint(side));
		prop.quaternion.copy(worldQ("hand_" + side));
	}
	function kettlebellProp(prop, side, hanging = false) {
		handProp(prop, side);
		// The bell hangs below a horizontal grip while rowing; for presses
		// it rotates behind the hand to sit against the outside of the forearm.
		if (hanging) prop.quaternion.copy(handFrame(V(0, 1, 0), V(1, 0, 0)));
		else prop.rotateX(0.78);
	}
	function atBar(prop, zOffset = 0, yOffset = 0) {
		prop.position.copy(heldPoint("l")).add(heldPoint("r")).multiplyScalar(0.5);
		prop.position.z += zOffset;
		prop.position.y += yOffset;
	}
	function setFreeArm(
		side,
		s,
		direction = V(s * 0.04, -0.24, 0.04),
		lower = V(0, -0.24, 0.01),
		closed = 0.2,
	) {
		arm(side, direction, lower);
		setWorldQ("hand_" + side, handFrame(lower, V(0, 0, 1)));
		if (closed) grip(side, closed);
	}
	function standing(
		pitch = 0,
		hip = V(0, 0.895, 0),
		footSpread = 0.18,
		stance = 0,
	) {
		reset();
		tiltPelvis(pitch, hip);
		for (const [side, s] of sides) {
			legs(side, V(s * footSpread, 0.069, s * stance), V(s * 0.14, 0, 1));
		}
	}
	function seat(
		hipHeight = 0.53,
		back = true,
		backPitch = 0,
		z = 0,
		facing = 1,
	) {
		block(equipment, [0.42, 0.09, 0.39], V(0, hipHeight - 0.105, z), pad);
		block(
			equipment,
			[0.075, hipHeight - 0.1, 0.075],
			V(0, (hipHeight - 0.1) / 2, z),
			steel,
		);
		block(equipment, [0.53, 0.07, 0.48], V(0, 0.035, z), dark);
		if (back) {
			const support = block(
				equipment,
				[0.4, 0.64, 0.075],
				V(0, hipHeight + 0.27, z - facing * 0.16),
				pad,
			);
			support.rotation.x = backPitch;
		}
	}
	function seated(
		pitch = -0.04,
		hipHeight = 0.53,
		z = 0,
		feetZ = 0.48,
		footY = 0.069,
	) {
		reset();
		tiltPelvis(pitch, V(0, hipHeight, z));
		for (const [side, s] of sides)
			legs(side, V(s * 0.18, footY, z + feetZ), V(s * 0.1, 0, 1));
	}
	function liePitch(incline) {
		return -pi / 2 + incline;
	}
	function lie(incline = 0, floor = false, hipZ = 0) {
		const hipY = floor ? 0.115 : 0.59;
		const pitch = liePitch(incline);
		reset(pitch, 0, 0);
		setWorldP("pelvis", V(0, hipY, hipZ));
		for (const [side, s] of sides) {
			const decline = incline < -0.03 && !floor;
			legs(
				side,
				decline
					? V(s * 0.18, hipY + 0.24, hipZ + 0.52)
					: V(s * 0.21, 0.069, hipZ + (floor ? 0.42 : 0.55)),
				V(s * 0.18, 1, 0.55),
			);
		}
		return { pitch, hipY, hipZ };
	}
	function bench(incline = 0, floor = false, hipZ = 0) {
		if (floor) {
			block(equipment, [0.62, 0.012, 1.75], V(0, 0.007, hipZ - 0.26), pad);
			return;
		}
		const hip = V(0, 0.59, hipZ),
			pitch = liePitch(incline);
		const up = axis(pitch),
			front = normal(pitch);
		const centre = hip
			.clone()
			.addScaledVector(up, 0.34)
			.addScaledVector(front, -0.15);
		const back = block(equipment, [0.36, 0.98, 0.075], centre, pad);
		back.rotation.x = pitch;
		const seatCentre = hip
			.clone()
			.addScaledVector(front, -0.15)
			.addScaledVector(up, -0.23);
		const seatPad = block(equipment, [0.36, 0.48, 0.075], seatCentre, pad);
		seatPad.rotation.x = incline > 0.1 ? -pi / 2 : pitch;
		for (const p of [centre, seatCentre]) {
			const h = Math.max(0.18, p.y - 0.05);
			block(equipment, [0.075, h, 0.075], V(0, h / 2, p.z), steel);
			block(equipment, [0.6, 0.07, 0.11], V(0, 0.035, p.z), dark);
		}
		if (incline < -0.03) {
			for (const z of [hipZ + 0.38, hipZ + 0.55])
				rod(equipment, V(-0.32, 0.76, z), V(0.32, 0.76, z), 0.045, pad);
		}
	}
	function cableStation(x, z, height, dual = false) {
		// A weight stack, pulley track and visible moving cables form the apparatus.
		const selected = dual ? [x, -x] : [x];
		for (const px of selected) stack(px, z, Math.max(1.83, height + 0.17));
	}
	function attachCables(anchors, material = cableMat) {
		return anchors.map((anchor) => ({
			anchor,
			line: link(material, material === strap ? 0.012 : 0.007),
			grip: handle(),
		}));
	}
	function cableTo(connection, point, q) {
		connection.line.set(connection.anchor, point);
		connection.grip.position.copy(point);
		if (q) connection.grip.quaternion.copy(q);
	}

	function benchPress(o) {
		const incline = o.incline || 0,
			floor = !!o.floor;
		let props = [],
			bar;
		return {
			setup() {
				bench(incline, floor);
				if (o.kind === "barbell" || o.kind === "smith") {
					bar = barbell();
					// Align the guide uprights with the chest position.
					const z = -0.44 * Math.cos(incline) + 0.12 * Math.sin(incline);
					rails(0.67, z, floor ? 1.3 : 1.68, o.kind === "smith");
				} else
					props = Array.from({ length: o.one ? 1 : 2 }, () =>
						o.kind === "kettlebell" ? kettlebell() : dumbbell(),
					);
				return camera(
					V(0, floor ? 0.55 : 0.83, -0.18),
					floor ? 0.86 : 1.0,
					V(3.3, 1.95, 1.65),
				);
			},
			draw(t) {
				lie(incline, floor);
				const u = cycle(t);
				const shoulders = worldP("upperarm_l")
					.add(worldP("upperarm_r"))
					.multiplyScalar(0.5);
				const depth = floor ? 0.18 : 0.11;
				const width = o.squeeze ? 0.063 : o.fly ? mixed(0.14, 0.75, u) : 0.3;
				for (const [side, s] of sides) {
					if (o.one && s < 0) {
						reach(
							side,
							V(-0.39, 0.14, 0.15),
							V(-1, 0, 0),
							V(-0.2, 0, 0.4),
							V(0, 1, 0),
							0,
						);
						continue;
					}
					const target = V(
						s * width,
						shoulders.y + mixed(0.47, depth, u),
						shoulders.z + (o.kind === "smith" ? 0.06 : mixed(0.04, 0.15, u)),
					);
					if (o.fly) {
						target.y = shoulders.y + mixed(0.56, 0.07, u);
						target.z = shoulders.z + 0.025;
					}
					const handDir = o.fly ? V(s * u * 0.9, 1 - u * 0.8, 0.1) : V(0, 1, 0);
					reach(
						side,
						target,
						V(s, -0.75, 0.48),
						handDir,
						o.squeeze || o.fly ? V(0, 0, 1) : V(1, 0, 0),
						0.83,
					);
					if (!bar) {
						const prop = props[o.one ? 0 : s > 0 ? 0 : 1];
						if (o.kind === "kettlebell") kettlebellProp(prop, side);
						else handProp(prop, side);
					}
				}
				if (bar) atBar(bar);
			},
		};
	}
	register(
		[
			[1, { kind: "barbell" }],
			[2, { kind: "barbell", incline: 0.48 }],
			[3, { kind: "barbell", incline: -0.23 }],
			[4, { kind: "barbell", floor: true }],
			[6, { kind: "dumbbell", incline: 0.48 }],
			[7, { kind: "dumbbell", incline: -0.23 }],
			[8, { kind: "dumbbell", floor: true }],
			[9, { kind: "dumbbell", squeeze: true }],
			[10, { kind: "kettlebell" }],
			[11, { kind: "kettlebell", floor: true, one: true }],
			[14, { kind: "smith" }],
			[15, { kind: "smith", incline: 0.48 }],
			[16, { kind: "smith", incline: -0.23 }],
			[17, { kind: "dumbbell", fly: true }],
			[18, { kind: "dumbbell", fly: true, incline: 0.48 }],
		],
		benchPress,
	);

	function chestMachine(o) {
		let pivots = [],
			levers = [],
			handles = [],
			weights;
		return {
			setup() {
				pivots = [];
				levers = [];
				handles = [];
				seat(0.56, true, -0.12);
				weights = stack(0.76, -0.22, 1.64);
				for (const [side, s] of sides) {
					post(s * 0.54, 0, -0.17, 1.45);
					const pivot = V(s * 0.54, o.fly ? 1.02 : 1.2, -0.05);
					pivots.push(pivot);
					levers.push(link(steel, 0.032));
					handles.push(handle());
				}
				return camera(V(0.14, 0.92, 0.09), 1.12, V(3, 1.45, 3.3));
			},
			draw(t) {
				seated(o.incline ? -0.18 : -0.04, 0.56);
				const u = cycle(t);
				const shoulder = worldP("upperarm_l");
				const y = shoulder.y + (o.incline ? 0.16 : 0);
				for (const [side, s] of sides) {
					const i = s > 0 ? 0 : 1;
					let target, pole;
					if (o.fly) {
						target = V(s * mixed(0.61, 0.1, u), y, mixed(0.1, 0.47, u));
						pole = V(s, 0.2, -0.7);
					} else {
						target = V(
							s * 0.28,
							y + (o.incline ? 0.08 * u : 0),
							mixed(0.13, 0.45, u),
						);
						pole = V(s, -0.65, -0.5);
					}
					reach(
						side,
						target,
						pole,
						V(0, 0.1, 1),
						o.fly ? V(0, 1, 0) : V(1, 0, 0),
					);
					const p = heldPoint(side);
					levers[i].set(pivots[i], p);
					handProp(handles[i], side);
				}
				weights.position.y = u * 0.12;
			},
		};
	}
	register(
		[
			[12, {}],
			[13, { incline: true }],
			[22, { fly: true }],
		],
		chestMachine,
	);

	function standingChest(o) {
		let connections = [];
		return {
			setup() {
				const anchorY =
					o.level === "high" ? 1.81 : o.level === "low" ? 0.17 : 1.31;
				const anchors = sides.map(([, s]) => V(s * 0.85, anchorY, -0.33));
				if (o.band) {
					post(-0.72, 0, -0.33, 1.6);
					post(0.72, 0, -0.33, 1.6);
					rod(
						equipment,
						V(-0.72, anchorY, -0.33),
						V(0.72, anchorY, -0.33),
						0.018,
						steel,
					);
				} else cableStation(0.85, -0.33, anchorY, true);
				connections = attachCables(anchors, o.band ? strap : cableMat);
				return camera(V(0, 0.95, 0), 1.18, V(2.4, 1.5, 4));
			},
			draw(t) {
				const u = cycle(t);
				standing(0.12, V(0, 0.875, -0.04), 0.16, 0.12);
				const sh = worldP("upperarm_l");
				const yEnd =
					o.level === "high"
						? sh.y - 0.35
						: o.level === "low"
							? sh.y + 0.13
							: sh.y;
				const yStart =
					o.level === "high"
						? sh.y + 0.12
						: o.level === "low"
							? sh.y - 0.45
							: sh.y;
				for (const [side, s] of sides) {
					const i = s > 0 ? 0 : 1;
					const target = o.press
						? V(s * 0.22, sh.y - 0.035, mixed(0.14, 0.45, u))
						: V(
								s * mixed(0.69, 0.09, u),
								mixed(yStart, yEnd, u),
								mixed(0.02, 0.54, u),
							);
					reach(
						side,
						target,
						V(s, -0.4, -0.35),
						V(0, 0.12, 1),
						o.press ? V(1, 0, 0) : V(0, 1, 0),
					);
					cableTo(connections[i], heldPoint(side), worldQ("hand_" + side));
				}
			},
		};
	}
	register(
		[
			[19, { level: "high" }],
			[20, { level: "low" }],
			[21, {}],
			[23, { band: true }],
			[24, { band: true, press: true }],
		],
		standingChest,
	);

	// Set a straight ankle-to-shoulder body line without changing leg
	// segment lengths. Contact points remain fixed as the trunk inclines.
	function faceDownPlank(
		shoulderHeight,
		footHeight = 0.135,
		footZ = -0.86,
		spread = 0.17,
	) {
		const rise = Math.max(
			-0.85,
			Math.min(0.85, (shoulderHeight - footHeight) / 1.265),
		);
		const direction = V(0, rise, Math.sqrt(1 - rise * rise));
		const pitch = Math.atan2(direction.z, direction.y);
		reset(pitch);
		const hip = V(0, footHeight, footZ).addScaledVector(direction, 0.822);
		setWorldP("pelvis", hip);
		for (const [side, s] of sides)
			legs(side, V(s * spread, footHeight, footZ), V(s * 0.06, -1, 0), 0.8);
	}
	function pushup(o) {
		let bands = [];
		return {
			setup() {
				if (o.hands || o.feet) {
					const z = o.hands ? 0.43 : -0.86;
					block(equipment, [0.76, 0.36, 0.43], V(0, 0.18, z), pad);
					block(equipment, [0.8, 0.045, 0.45], V(0, 0.022, z), dark);
				}
				if (o.band)
					bands = [link(strap, 0.013), link(strap, 0.013), link(strap, 0.013)];
				return camera(V(0, 0.5, -0.13), 0.98, V(3.6, 1.45, 2.2));
			},
			draw(t) {
				const u = cycle(t);
				const handHeight = o.hands ? 0.365 : 0.025;
				const footHeight = o.feet ? 0.495 : 0.135;
				faceDownPlank(handHeight + mixed(0.44, 0.13, u), footHeight);
				for (const [side, s] of sides) {
					reach(
						side,
						V(s * 0.27, handHeight, 0.43),
						V(s, -0.15, -0.55),
						V(0, 0, 1),
						V(1, 0, 0),
						0,
					);
					if (o.band)
						bands[s > 0 ? 0 : 1].set(
							heldPoint(side),
							worldP("upperarm_" + side).add(V(0, 0.1, 0)),
						);
				}
				if (o.band)
					bands[2].set(
						worldP("upperarm_l").add(V(0, 0.1, -0.03)),
						worldP("upperarm_r").add(V(0, 0.1, -0.03)),
					);
			},
		};
	}
	register(
		[
			[25, {}],
			[26, { hands: true }],
			[27, { feet: true }],
			[29, { band: true }],
		],
		pushup,
	);

	function dips(o) {
		let platform;
		return {
			setup() {
				for (const s of [-1, 1]) {
					post(s * 0.31, 0, -0.32, 1.13);
					post(s * 0.31, 0, 0.3, 1.13);
					rod(
						equipment,
						V(s * 0.31, 1.14, -0.38),
						V(s * 0.31, 1.14, 0.38),
						0.027,
						steel,
					);
				}
				if (o.assist) {
					stack(0.8, -0.1, 1.6);
					platform = block(
						equipment,
						[0.38, 0.1, 0.43],
						V(0, 0.63, -0.15),
						pad,
					);
				}
				return camera(V(0, 1.03, 0), 1.09, V(3.2, 1.45, 3.0));
			},
			draw(t) {
				const u = cycle(t);
				standing(0.26, V(0, mixed(1.12, 0.78, u), mixed(-0.07, 0.04, u)), 0.14);
				for (const [side, s] of sides) {
					const hip = worldP("thigh_" + side);
					legs(side, V(s * 0.14, hip.y - 0.52, -0.25), V(s * 0.1, -0.2, 1));
					reach(
						side,
						V(s * 0.31, 1.14, 0.08),
						V(s, 0.2, -1),
						V(0, 0, 1),
						V(0, 1, 0),
					);
				}
				if (platform) platform.position.y = worldP("calf_l").y - 0.08;
			},
		};
	}
	register(
		[
			[28, {}],
			[30, { assist: true }],
		],
		dips,
	);

	function pullup(o) {
		let assistance;
		return {
			setup() {
				const height = o.horizontal ? 1.0 : 2.15;
				rails(0.83, 0, height, false);
				// Parallel bars for the neutral grip, versus a straight pull-up bar.
				if (o.neutral)
					for (const s of [-1, 1])
						rod(
							equipment,
							V(s * 0.22, height, -0.13),
							V(s * 0.22, height, 0.16),
							0.024,
							rubber,
						);
				if (o.band) assistance = link(strap, 0.018);
				if (o.assist) {
					stack(0.97, 0, 2.1);
					assistance = block(
						equipment,
						[0.44, 0.09, 0.43],
						V(0, 0.65, 0.1),
						pad,
					);
				}
				return camera(
					V(0, height * 0.52, 0),
					o.horizontal ? 1.03 : 1.28,
					V(3.3, 1.3, 3.1),
				);
			},
			draw(t) {
				const u = cycle(t),
					h = o.horizontal ? 1.0 : 2.15,
					width = o.wide ? 0.54 : o.neutral ? 0.23 : 0.34;
				if (o.horizontal) {
					const footY = 0.069,
						footZ = 1.03;
					const rise = (mixed(0.51, 0.9, u) - footY) / 1.265;
					const direction = V(0, rise, -Math.sqrt(1 - rise * rise));
					reset(Math.atan2(direction.z, direction.y));
					setWorldP(
						"pelvis",
						V(0, footY, footZ).addScaledVector(direction, 0.822),
					);
					for (const [side, s] of sides)
						legs(side, V(s * 0.16, footY, footZ), V(s * 0.06, 1, 0));
				} else {
					reset();
					// Solve the hanging height against the widest grip. The wrist
					// remains within the two-bone reach at the bottom of the cycle.
					const shoulder = rest.get("upperarm_l").worldP;
					const hip = rest.get("pelvis").worldP;
					const armLength =
						rest.get("lowerarm_l").p.length() +
						rest.get("hand_l").p.length() -
						0.018;
					const dx = width - shoulder.x;
					const low =
						h -
						0.106 -
						(shoulder.y - hip.y) -
						Math.sqrt(
							Math.max(0.04, armLength * armLength - dx * dx - 0.09 * 0.09),
						);
					setWorldP("pelvis", V(0, mixed(low, 1.55, u), 0.045));
					for (const [side, s] of sides) {
						const hip = worldP("thigh_" + side);
						legs(side, V(s * 0.15, hip.y - 0.72, -0.17), V(s * 0.1, 0, 1));
					}
				}
				for (const [side, s] of sides) {
					const target = V(s * width, h, o.neutral ? 0.03 : 0);
					const palm = o.reverse ? V(0, 1, -0.08) : V(0, 1, 0.08);
					reach(
						side,
						target,
						V(s * 0.8, -1, 0.12),
						palm,
						o.neutral ? V(0, 0, 1) : o.reverse ? V(-1, 0, 0) : V(1, 0, 0),
						0.9,
					);
				}
				if (o.band) assistance.set(V(0, 2.15, 0), worldP("foot_l"));
				if (o.assist) assistance.position.y = worldP("calf_l").y - 0.08;
			},
		};
	}
	register(
		[
			[31, {}],
			[32, { reverse: true }],
			[33, { neutral: true }],
			[34, { wide: true }],
			[35, { band: true }],
			[36, { assist: true }],
			[37, { horizontal: true }],
		],
		pullup,
	);

	function bentRow(o) {
		let weights = [],
			bar,
			lever,
			platform;
		return {
			setup() {
				if (o.kind === "barbell" || o.kind === "smith") {
					bar = o.tbar ? addGroup() : barbell();
					if (o.kind === "smith") rails(0.7, 0.14, 1.8, true);
					if (o.tbar) {
						lever = link(steel, 0.024);
						block(equipment, [0.3, 0.1, 0.3], V(0, 0.05, -0.85), dark);
						rod(bar, V(-0.22, 0, 0), V(0.22, 0, 0), 0.022, rubber);
						rod(bar, V(0, 0, 0), V(0, 0, 0.21), 0.025, steel);
						rod(bar, V(0, 0, 0.09), V(0, 0, 0.16), 0.13, rubber, 32);
					}
				} else
					weights = Array.from({ length: o.one ? 1 : 2 }, () =>
						o.kind === "kettlebell" ? kettlebell() : dumbbell(),
					);
				if (o.chestPad || o.support) {
					const pitch = o.horizontal ? pi / 2 : 1.04;
					const torso = block(
						equipment,
						[0.37, 0.9, 0.075],
						V(0, o.horizontal ? 1.0 : 0.86, 0.26),
						pad,
					);
					torso.rotation.x = pitch;
					if (o.horizontal)
						block(equipment, [0.37, 0.075, 0.92], V(0, 0.99, -0.61), pad);
					if (o.horizontal) {
						// End supports leave the entire bar path under the narrow pad open.
						for (const z of [-0.85, 0.65]) {
							block(equipment, [0.08, 0.96, 0.08], V(0, 0.48, z), steel);
							block(equipment, [0.64, 0.07, 0.15], V(0, 0.035, z), dark);
						}
					} else if (o.tbar) {
						// The support straddles the central rotating shaft.
						for (const s of [-1, 1]) {
							block(
								equipment,
								[0.08, 0.69, 0.08],
								V(s * 0.27, 0.345, 0.26),
								steel,
							);
							rod(
								equipment,
								V(s * 0.27, 0.69, 0.26),
								V(s * 0.13, 0.81, 0.26),
								0.032,
								steel,
							);
						}
						block(equipment, [0.68, 0.07, 0.15], V(0, 0.035, 0.26), dark);
					} else {
						block(equipment, [0.08, 0.73, 0.08], V(0, 0.365, 0.26), steel);
						block(equipment, [0.64, 0.07, 0.15], V(0, 0.035, 0.26), dark);
					}
					if (o.support) torso.position.set(-0.25, 0.62, 0.33);
					if (o.tbar)
						block(equipment, [0.6, 0.13, 0.42], V(0, 0.065, -0.27), dark);
				}
				if (o.plank) {
					block(equipment, [0.66, 0.01, 1.66], V(0, 0.007, 0), pad);
				}
				if (o.fromFloor)
					platform = block(
						equipment,
						[0.45, 0.07, 0.11],
						V(0, 0.035, 0.4),
						dark,
					);
				return camera(V(0, 0.88, 0.17), 1.06, V(3.4, 1.55, 2.5));
			},
			draw(t) {
				const u = cycle(t);
				if (o.plank) {
					faceDownPlank(0.59, 0.135, -0.86, 0.29);
				} else if (o.horizontal) {
					reset(pi / 2);
					setWorldP("pelvis", V(0, 1.12, -0.25));
					for (const [side, s] of sides)
						legs(side, V(s * 0.18, 1.11, -1.06), V(s * 0.1, -0.5, 0.1));
				} else {
					standing(
						o.fromFloor ? 1.35 : o.support ? 0.99 : o.chestPad ? 1.04 : 1.06,
						V(0, o.fromFloor ? 0.62 : 0.85, -0.22),
						0.19,
					);
				}
				const sh = worldP("upperarm_l");
				for (const [side, s] of sides) {
					const working = !o.one || s > 0;
					let target;
					if (!working) {
						target = o.plank ? V(-0.28, 0.1, 0.42) : V(-0.29, 0.65, 0.33);
					} else {
						const yLow = o.fromFloor ? 0.13 : Math.max(0.15, sh.y - 0.46);
						target = V(
							s * (o.tbar ? 0.13 : o.kind === "barbell" ? 0.28 : 0.25),
							mixed(yLow, sh.y - 0.12, u),
							mixed(sh.z + 0.03, sh.z - 0.25, u),
						);
						if (o.horizontal) {
							target.y = mixed(sh.y - 0.46, 0.925, u);
							target.z = mixed(sh.z + 0.03, sh.z - 0.2, u);
						}
						if (o.fromFloor) target.z = mixed(sh.z + 0.04, sh.z - 0.12, u);
						if (o.kind === "smith") target.z = 0.185;
						if (o.tbar) {
							const angle = mixed(0.37, 0.68, u);
							target.y = 0.05 + 1.22 * Math.sin(angle);
							target.z = -0.85 + 1.22 * Math.cos(angle);
						}
						if (o.plank && s < 0) target = V(-0.28, 0.1, 0.42);
						if (o.plank) {
							const part =
								s > 0
									? t < 0.5
										? cycle(t * 2)
										: 0
									: t >= 0.5
										? cycle((t - 0.5) * 2)
										: 0;
							target = V(
								s * 0.29,
								mixed(0.1, 0.48, part),
								mixed(0.43, 0.23, part),
							);
						}
					}
					reach(
						side,
						target,
						V(s * 0.45, 0.4, -1),
						V(0, -1, o.reverse ? -0.14 : 0.1),
						o.reverse ? V(-1, 0, 0) : V(1, 0, 0),
						0.84,
					);
					if (working && !bar) {
						const weight = weights[o.one ? 0 : s > 0 ? 0 : 1];
						if (o.kind === "kettlebell") kettlebellProp(weight, side, true);
						else handProp(weight, side);
					}
				}
				if (bar) atBar(bar);
				if (lever) {
					const angle = mixed(0.37, 0.68, u);
					const pivot = V(0, 0.05, -0.85);
					const direction = V(0, Math.sin(angle), Math.cos(angle));
					bar.position.copy(pivot).addScaledVector(direction, 1.22);
					bar.quaternion.setFromUnitVectors(V(0, 0, 1), direction);
					lever.set(pivot, bar.position);
				}
			},
		};
	}
	register(
		[
			[38, { kind: "barbell" }],
			[39, { kind: "barbell", reverse: true }],
			[40, { kind: "barbell", fromFloor: true }],
			[41, { kind: "barbell", chestPad: true, horizontal: true }],
			[42, { kind: "barbell", tbar: true }],
			[43, { kind: "barbell", tbar: true, chestPad: true }],
			[44, { kind: "dumbbell", one: true, support: true }],
			[45, { kind: "dumbbell" }],
			[46, { kind: "dumbbell", chestPad: true }],
			[47, { kind: "dumbbell", plank: true }],
			[48, { kind: "kettlebell", one: true }],
			[49, { kind: "smith" }],
		],
		bentRow,
	);

	function cablePull(o) {
		let connections = [],
			bar,
			weight,
			lever = [];
		return {
			setup() {
				const high = o.vertical || o.straight;
				const y = high ? 2.06 : 0.33,
					z = 0.76;
				if (o.band) {
					post(0, 0, z, high ? 2.18 : 0.7);
					rod(equipment, V(-0.38, y, z), V(0.38, y, z), 0.027, steel);
				} else {
					weight = stack(-0.69, z, high ? 2.2 : 1.53);
					rod(equipment, V(-0.69, y, z), V(0, y, z), 0.025, steel);
				}
				if (o.machine) {
					post(-0.5, 0, z, 1.68);
					post(0.5, 0, z, 1.68);
					lever = [link(steel, 0.03), link(steel, 0.03)];
				}
				if (!o.straight) seat(0.53, false);
				if (o.machine && !high) {
					block(equipment, [0.29, 0.37, 0.08], V(0, 0.93, 0.23), pad);
					block(equipment, [0.07, 0.61, 0.07], V(0, 0.34, 0.23), steel);
				}
				if (high && !o.straight && !o.band) {
					rod(equipment, V(-0.27, 0.64, 0.29), V(0.27, 0.64, 0.29), 0.052, pad);
					post(-0.29, 0, 0.29, 0.57);
				}
				if (!high && !o.straight) {
					block(equipment, [0.48, 0.11, 0.36], V(0, 0.11, 0.6), rubber);
					rod(
						equipment,
						V(-0.28, 0.18, 0.62),
						V(0.28, 0.18, 0.62),
						0.03,
						steel,
					);
				}
				if (
					!o.one &&
					!o.machine &&
					!o.band &&
					(o.vertical || o.straight || o.neutral)
				) {
					bar = addGroup();
					if (o.neutral) {
						rod(bar, V(-0.12, 0, 0.09), V(0.12, 0, 0.09), 0.018, steel);
						for (const s of [-1, 1])
							rod(
								bar,
								V(s * 0.1, 0, -0.08),
								V(s * 0.1, 0, 0.09),
								0.018,
								rubber,
							);
					} else rod(bar, V(-0.45, 0, 0), V(0.45, 0, 0), 0.019, steel);
				}
				const anchors = sides.map(([, s]) =>
					V(o.machine ? s * 0.47 : o.band ? s * 0.14 : 0, y, z),
				);
				connections = attachCables(anchors, o.band ? strap : cableMat);
				if (o.one) connections[1].grip.visible = false;
				return camera(
					V(0.12, high ? 1.05 : 0.85, 0.23),
					high ? 1.22 : 1.02,
					V(3.25, 1.45, 2.95),
				);
			},
			draw(t) {
				const u = cycle(t),
					high = o.vertical || o.straight;
				if (o.straight) standing(0.16, V(0, 0.88, -0.06), 0.19);
				else seated(o.vertical ? -0.1 : 0, 0.53, 0, 0.56, !high ? 0.17 : 0.069);
				const sh = worldP("upperarm_l"),
					hip = worldP("pelvis");
				for (const [side, s] of sides) {
					const i = s > 0 ? 0 : 1;
					if (o.one && s < 0) {
						setFreeArm(side, s);
						continue;
					}
					let target,
						direction = high ? V(0, 1, 0.08) : V(0, 0, 1);
					if (o.straight) {
						const angle = mixed(0.91, 2.93, u);
						direction = V(
							s * 0.03,
							Math.cos(angle),
							Math.sin(angle),
						).normalize();
						target = worldP("upperarm_" + side).addScaledVector(
							direction,
							0.574,
						);
					} else if (high) {
						target = V(
							s * (o.neutral ? 0.1 : o.one ? 0.28 : 0.32),
							mixed(sh.y + 0.47, sh.y + 0.04, u),
							mixed(0.18, 0.27, u),
						);
					} else
						target = V(
							s * (o.neutral ? 0.1 : 0.22),
							mixed(hip.y + 0.12, hip.y + 0.18, u),
							mixed(0.51, 0.16, u),
						);
					reach(
						side,
						target,
						V(s, 0.2, high ? 0.25 : -1),
						direction,
						o.neutral ? V(0, 0, 1) : o.reverse ? V(-1, 0, 0) : V(1, 0, 0),
					);
					const p = heldPoint(side);
					cableTo(connections[i], p, worldQ("hand_" + side));
					if (lever.length) lever[i].set(connections[i].anchor, p);
					if (bar) connections[i].grip.visible = false;
				}
				if (bar) {
					atBar(bar);
					connections[0].line.set(connections[0].anchor, bar.position);
					connections[1].line.set(bar.position, bar.position.clone());
				}
				if (weight) weight.position.y = 0.14 * u;
			},
		};
	}
	register(
		[
			[50, { machine: true }],
			[51, { vertical: true, machine: true }],
			[52, { vertical: true }],
			[53, { vertical: true, neutral: true }],
			[54, { vertical: true, reverse: true }],
			[55, { vertical: true, one: true }],
			[56, { neutral: true }],
			[57, { one: true }],
			[58, { band: true, neutral: true }],
			[59, { vertical: true, band: true }],
			[60, { straight: true }],
		],
		cablePull,
	);

	function pullover(o) {
		let prop,
			levers = [],
			arms = [],
			pads = [],
			weights;
		return {
			setup() {
				if (o.machine) {
					seat(0.55, true);
					weights = stack(-0.77, -0.2, 1.75);
					levers = [];
					arms = [];
					pads = [];
					for (const [, s] of sides) {
						post(s * 0.49, 0, -0.1, 1.48);
						rod(
							equipment,
							V(s * 0.49, 1.3, -0.1),
							V(s * 0.49, 1.3, 0.08),
							0.042,
							steel,
						);
						levers.push(link(steel, 0.031));
						arms.push(link(steel, 0.021));
						pads.push(block(equipment, [0.12, 0.09, 0.19], V(), pad));
					}
				} else {
					bench(0);
					prop = dumbbell();
				}
				return camera(V(0, 0.76, -0.25), 1.05, V(3.2, 1.75, 2.5));
			},
			draw(t) {
				const u = cycle(t);
				if (o.machine) {
					seated(-0.04, 0.55);
					const angle = mixed(0.74, 2.48, u);
					for (const [side, s] of sides) {
						const i = s > 0 ? 0 : 1;
						const upper = V(
							s * 0.11,
							Math.cos(angle),
							Math.sin(angle),
						).normalize();
						const lower = V(
							0,
							Math.cos(angle - 0.45),
							Math.sin(angle - 0.45),
						).normalize();
						arm(side, upper, lower, lower);
						setWorldQ("hand_" + side, handFrame(lower, V(1, 0, 0)));
						grip(side, 0.45);
						const elbow = worldP("lowerarm_" + side);
						const centre = elbow.clone().addScaledVector(lower, 0.1);
						const support = V(
							0,
							-Math.sin(angle - 0.45),
							Math.cos(angle - 0.45),
						);
						centre.addScaledVector(support, 0.07);
						pads[i].position.copy(centre);
						pads[i].quaternion.setFromUnitVectors(V(0, 0, 1), lower);
						const joint = V(s * 0.49, centre.y, centre.z);
						levers[i].set(V(s * 0.49, 1.3, 0.08), joint);
						arms[i].set(joint, centre);
					}
					weights.position.y = 0.14 * u;
				} else {
					lie();
					const angle = mixed(0, 1.42, u);
					const direction = V(0, Math.cos(angle), -Math.sin(angle));
					const sh = worldP("upperarm_l");
					for (const [side, s] of sides) {
						const target = V(s * 0.063, sh.y, sh.z).addScaledVector(
							direction,
							0.54,
						);
						reach(
							side,
							target,
							V(s * 0.25, -0.3, -1),
							direction,
							V(1, 0, 0),
							0.65,
						);
					}
					atBar(prop);
					// One head rests between the palms; the other extends away
					// from the hands along the direction of the pullover.
					prop.quaternion.setFromUnitVectors(axisX, direction);
					prop.position.addScaledVector(direction, 0.105);
				}
			},
		};
	}
	register(
		[
			[61, {}],
			[62, { machine: true }],
		],
		pullover,
	);

	function deadlift(o) {
		let bar;
		return {
			setup() {
				bar = barbell(0.84, !!o.trap);
				return camera(V(0, 0.88, 0.1), 1.04, V(3.3, 1.5, 2.8));
			},
			draw(t) {
				const u = cycle(t);
				standing(1.02 * u, V(0, 0.895 - 0.34 * u, -0.18 * u), 0.2);
				const sh = worldP("upperarm_l");
				const y = Math.max(o.trap ? 0.18 : 0.17, sh.y - 0.575);
				const z = o.trap ? 0.08 : 0.23;
				for (const [side, s] of sides)
					reach(
						side,
						V(s * (o.trap ? 0.29 : 0.28), y, z),
						V(s, 0.2, -1),
						V(0, -1, 0),
						o.trap ? V(0, 0, 1) : V(1, 0, 0),
					);
				atBar(bar, 0, o.trap ? -0.05 : 0);
			},
		};
	}
	register(
		[
			[63, {}],
			[64, { trap: true }],
		],
		deadlift,
	);

	function shrug(o) {
		let props = [],
			bar;
		return {
			setup() {
				if (o.bar) bar = barbell();
				else props = [dumbbell(), dumbbell()];
				return camera();
			},
			draw(t) {
				const u = cycle(t);
				standing();
				for (const [side, s] of sides) {
					const name = "clavicle_" + side;
					setWorldP(name, worldP(name).add(V(0, 0.06 * u, 0)));
					const sh = worldP("upperarm_" + side);
					reach(
						side,
						V(s * (o.bar ? 0.26 : 0.29), sh.y - 0.58, o.bar ? 0.19 : 0.015),
						V(s, 0, -1),
						V(0, -1, 0),
						o.bar ? V(1, 0, 0) : V(0, 0, 1),
					);
					if (!bar) handProp(props[s > 0 ? 0 : 1], side);
				}
				if (bar) atBar(bar);
			},
		};
	}
	register(
		[
			[65, { bar: true }],
			[66, {}],
		],
		shrug,
	);

	function overhead(o) {
		let bar,
			weights = [],
			connections = [],
			lever,
			stackWeights,
			landmine;
		return {
			setup() {
				if (o.seated) seat(0.54, true, -0.06);
				if (["barbell", "smith"].includes(o.kind) && !o.landmine) {
					bar = barbell();
					if (o.kind === "smith") rails(0.7, 0.16, 2.12, true);
				} else if (o.landmine) {
					landmine = link(steel, 0.02);
					block(equipment, [0.25, 0.07, 0.24], V(0.22, 0.035, 0.88), dark);
					weights = [handle()];
					const plate = new T.Mesh(
						new T.CylinderGeometry(0.11, 0.11, 0.06, 24),
						rubber,
					);
					plate.rotation.x = pi / 2;
					weights[0].add(plate);
					plate.position.z = 0.1;
				} else if (o.kind === "machine") {
					stackWeights = stack(0.72, -0.13, 1.94);
					for (const s of [-1, 1]) post(s * 0.48, 0, -0.1, 1.78);
					lever = sides.map(() => link(steel, 0.033));
					weights = [handle(), handle()];
				} else if (o.kind === "band") {
					connections = attachCables(
						sides.map(([, s]) => V(s * 0.18, 0.03, 0)),
						strap,
					);
				} else
					weights = Array.from({ length: o.one ? 1 : 2 }, () =>
						o.kind === "kettlebell" ? kettlebell() : dumbbell(),
					);
				return camera(
					V(0, o.seated ? 0.91 : 1.1, 0),
					o.seated ? 1.1 : 1.25,
					V(3.1, 1.42, 3.6),
				);
			},
			draw(t) {
				const u = cycle(t);
				const dip = o.push ? 0.1 * (1 - smooth(Math.min(1, u * 3.5))) : 0;
				if (o.seated) seated(-0.04, 0.54);
				else standing(dip, V(0, 0.895 - dip, 0), 0.18, o.landmine ? 0.14 : 0);
				const sh = worldP("upperarm_l");
				for (const [side, s] of sides) {
					const i = s > 0 ? 0 : 1;
					if (o.one && s < 0) {
						setFreeArm(side, s);
						continue;
					}
					const reachX = o.arnold
						? mixed(0.13, 0.27, u)
						: o.kind === "barbell" || o.kind === "smith"
							? 0.3
							: mixed(0.3, 0.23, u);
					let target = V(
						s * reachX,
						sh.y + mixed(0.11, 0.53, u),
						o.arnold ? mixed(0.24, 0.06, u) : mixed(0.12, 0.06, u),
					);
					if (o.kind === "smith") target.z = 0.205;
					if (o.landmine) {
						const angle = mixed(1.07, 1.29, u);
						target = V(
							0.22,
							0.05 + 1.66 * Math.sin(angle),
							0.88 - 1.66 * Math.cos(angle),
						);
					}
					const palmAxis = o.arnold
						? V(Math.cos(pi * (1 - u)), 0, Math.sin(pi * (1 - u)))
						: V(1, 0, 0);
					reach(side, target, V(s, -1, -0.1), V(0, 1, 0), palmAxis, 0.85);
					if (weights.length) {
						const prop = weights[o.one ? 0 : i];
						if (o.kind === "kettlebell") kettlebellProp(prop, side);
						else handProp(prop, side);
					}
					if (connections.length)
						cableTo(connections[i], heldPoint(side), worldQ("hand_" + side));
					if (Array.isArray(lever))
						lever[i].set(V(s * 0.48, 1.65, -0.08), heldPoint(side));
				}
				if (bar) atBar(bar);
				if (landmine) {
					const angle = mixed(1.07, 1.29, u);
					const pivot = V(0.22, 0.05, 0.88);
					const direction = V(0, Math.sin(angle), -Math.cos(angle));
					const end = pivot.clone().addScaledVector(direction, 1.66);
					weights[0].position.copy(end);
					weights[0].quaternion.setFromUnitVectors(V(0, 0, 1), direction);
					landmine.set(pivot, end);
				}
				if (stackWeights) stackWeights.position.y = 0.12 * u;
			},
		};
	}
	register(
		[
			[67, { kind: "barbell" }],
			[68, { kind: "barbell", seated: true }],
			[69, { kind: "barbell", push: true }],
			[70, { kind: "barbell", one: true, landmine: true }],
			[71, { kind: "dumbbell", seated: true }],
			[72, { kind: "dumbbell", seated: true, arnold: true }],
			[73, { kind: "dumbbell" }],
			[74, { kind: "kettlebell", one: true }],
			[75, { kind: "kettlebell" }],
			[76, { kind: "machine", seated: true }],
			[77, { kind: "smith", seated: true }],
			[78, { kind: "band" }],
		],
		overhead,
	);

	function verticalPushup(o) {
		return {
			setup() {
				block(equipment, [1.08, 0.018, 1.8], V(0, 0.009, 0), pad);
				if (o.wall)
					block(equipment, [1.0, 2.18, 0.11], V(0, 1.09, -0.5), mat("#ccd6d1"));
				return camera(
					V(0, o.wall ? 1.07 : 0.62, 0),
					o.wall ? 1.25 : 0.87,
					V(3.25, 1.65, 2.9),
				);
			},
			draw(t) {
				const u = cycle(t);
				if (o.wall) {
					reset(pi - 0.05);
					setWorldP("pelvis", V(0, mixed(0.98, 0.83, u), -0.15));
					for (const [side, s] of sides)
						legs(
							side,
							V(s * 0.13, mixed(1.77, 1.62, u), -0.253),
							V(s * 0.1, 0, 0.9),
							pi - 0.05,
						);
				} else {
					reset(pi * 0.76);
					setWorldP("pelvis", V(0, mixed(0.8, 0.68, u), -0.24));
					for (const [side, s] of sides)
						legs(side, V(s * 0.17, 0.093, -0.53), V(s * 0.1, 0.2, 1), -0.35);
				}
				for (const [side, s] of sides)
					reach(
						side,
						V(s * 0.27, 0.035, o.wall ? -0.12 : 0.19),
						V(s, 0.05, -0.5),
						V(0, 0, 1),
						V(1, 0, 0),
						0,
					);
			},
		};
	}
	register(
		[
			[79, {}],
			[80, { wall: true }],
		],
		verticalPushup,
	);

	function raise(o) {
		let props = [],
			bar,
			connections = [],
			levers = [],
			supports = [],
			weight;
		return {
			setup() {
				if (o.kind === "barbell") bar = barbell(0.73);
				else if (o.kind === "dumbbell")
					props = Array.from({ length: o.one ? 1 : 2 }, () => dumbbell());
				else if (o.kind === "cable" || o.kind === "band") {
					const anchors =
						o.kind === "band"
							? sides.map(([, s]) => V(s * 0.18, 0.04, 0))
							: o.front
								? sides.map(([, s]) => V(s * 0.13, 0.16, -0.7))
								: [V(-0.75, 0.17, 0), V(-0.75, 0.17, 0)];
					if (o.kind === "cable") {
						stack(o.front ? 0.68 : -0.78, o.front ? -0.7 : 0, 1.7);
						if (o.front) {
							block(equipment, [0.93, 0.1, 0.16], V(0.32, 0.05, -0.7), dark);
							rod(
								equipment,
								V(-0.17, 0.16, -0.7),
								V(0.68, 0.16, -0.7),
								0.027,
								steel,
							);
							for (const s of [-1, 1])
								rod(
									equipment,
									V(s * 0.13 - 0.03, 0.16, -0.7),
									V(s * 0.13 + 0.03, 0.16, -0.7),
									0.045,
									rubber,
								);
						}
					}
					connections = attachCables(
						anchors,
						o.kind === "band" ? strap : cableMat,
					);
					if (o.one) connections[1].grip.visible = false;
				} else if (o.kind === "machine") {
					seat(0.51, true);
					weight = stack(0.79, -0.12, 1.7);
					for (const s of [-1, 1]) post(s * 0.42, 0, -0.1, 1.41);
					levers = sides.map(() => link(steel, 0.036));
					props = [handle(), handle()];
					supports = sides.map(() =>
						block(equipment, [0.14, 0.075, 0.2], V(), pad),
					);
				}
				if (o.support) post(-0.51, 0, 0, 1.48);
				return camera(
					V(0, o.kind === "machine" ? 0.82 : 0.91, 0),
					1.1,
					V(3.0, 1.5, 3.55),
				);
			},
			draw(t) {
				const u = cycle(t),
					angle = mixed(0.1, 1.42, u);
				if (o.kind === "machine") seated(0, 0.51);
				else
					standing(
						o.reverse ? 0.98 : 0,
						V(0, o.reverse ? 0.82 : 0.895, o.reverse ? -0.2 : 0),
						0.18,
					);
				for (const [side, s] of sides) {
					const i = s > 0 ? 0 : 1;
					if (o.one && s < 0) {
						if (o.support)
							reach(
								side,
								V(-0.51, 1.15, 0),
								V(-1, -0.4, 0),
								V(0, 1, 0),
								V(0, 0, 1),
							);
						else setFreeArm(side, s);
						continue;
					}
					const sh = worldP("upperarm_" + side);
					let direction;
					if (o.front)
						direction = V(s * 0.04, -Math.cos(angle), Math.sin(angle));
					else
						direction = V(
							s * Math.sin(angle),
							-Math.cos(angle),
							o.reverse ? 0.07 : 0.1,
						);
					const handDir = direction.clone();
					const target = sh
						.clone()
						.addScaledVector(direction.normalize(), 0.52);
					reach(
						side,
						target,
						V(s, -0.2, -0.25),
						handDir,
						o.front ? V(1, 0, 0) : V(0, 0, 1),
						0.78,
					);
					if (props.length) handProp(props[o.one ? 0 : i], side);
					if (connections.length)
						cableTo(connections[i], heldPoint(side), worldQ("hand_" + side));
					if (levers.length) {
						const elbow = worldP("lowerarm_" + side);
						const wrist = worldP("hand_" + side);
						const lower = wrist.clone().sub(elbow).normalize();
						const down = V(-s * Math.cos(angle), -Math.sin(angle), 0);
						const centre = elbow
							.clone()
							.lerp(wrist, 0.35)
							.addScaledVector(down, 0.065);
						supports[i].position.copy(centre);
						supports[i].quaternion.setFromUnitVectors(V(0, 0, 1), lower);
						levers[i].set(V(s * 0.42, 1.25, -0.1), centre);
					}
				}
				if (bar) atBar(bar);
				if (weight) weight.position.y = 0.14 * u;
			},
		};
	}
	register(
		[
			[81, { kind: "dumbbell" }],
			[82, { kind: "dumbbell", one: true, support: true }],
			[83, { kind: "cable", one: true }],
			[84, { kind: "machine" }],
			[85, { kind: "band" }],
			[86, { kind: "dumbbell", front: true }],
			[87, { kind: "barbell", front: true }],
			[88, { kind: "cable", front: true }],
			[89, { kind: "band", front: true }],
			[90, { kind: "dumbbell", reverse: true }],
		],
		raise,
	);

	function reverseFly(o) {
		let connections = [],
			levers = [],
			handles = [];
		return {
			setup() {
				if (o.machine) {
					seat(0.53, false);
					block(equipment, [0.34, 0.49, 0.08], V(0, 0.93, 0.23), pad);
					block(equipment, [0.075, 0.55, 0.075], V(0, 0.4, 0.23), steel);
					stack(0.72, 0.12, 1.65);
					levers = sides.map(() => link(steel, 0.034));
					handles = [handle(), handle()];
				} else {
					cableStation(0.88, 0.47, 1.42, true);
					// Opposite cables cross in front of the body.
					connections = attachCables([
						V(-0.88, 1.35, 0.47),
						V(0.88, 1.35, 0.47),
					]);
				}
				return camera(
					V(0, 0.91, 0),
					1.13,
					o.machine ? V(3.0, 1.55, -2.6) : V(1.45, 1.55, 4.1),
				);
			},
			draw(t) {
				const u = cycle(t);
				if (o.machine) seated(0.03, 0.53);
				else standing(0.04);
				const sh = worldP("upperarm_l");
				for (const [side, s] of sides) {
					const i = s > 0 ? 0 : 1;
					const target = V(
						s * mixed(0.13, 0.55, u),
						sh.y,
						mixed(0.5, 0.035, u),
					);
					reach(
						side,
						target,
						V(s, -0.12, -0.5),
						V(s * 0.65 * u, 0.04, 1 - u * 0.8),
						V(0, 1, 0),
					);
					if (connections.length)
						cableTo(connections[i], heldPoint(side), worldQ("hand_" + side));
					if (levers.length) {
						levers[i].set(V(s * 0.45, 1.22, 0.2), heldPoint(side));
						handProp(handles[i], side);
					}
				}
			},
		};
	}
	register(
		[
			[91, { machine: true }],
			[92, {}],
		],
		reverseFly,
	);

	function facePull(o) {
		let cables = [],
			junction,
			trunk,
			weights;
		return {
			setup() {
				if (o.band) post(0, 0, 0.77, 1.65);
				else {
					weights = stack(-0.65, 0.77, 1.83);
					rod(equipment, V(-0.65, 1.52, 0.77), V(0, 1.52, 0.77), 0.025, steel);
				}
				junction = V(0, 1.49, 0.57);
				cables = attachCables([junction, junction], o.band ? strap : cableMat);
				trunk = link(o.band ? strap : cableMat, 0.012);
				return camera(
					V(0.06, 0.94, 0.17),
					1.1,
					o.band ? V(3.2, 1.5, 2.9) : V(4.1, 1.4, 0.65),
				);
			},
			draw(t) {
				const u = cycle(t);
				standing(0.02, V(0, 0.895, 0), 0.18, 0.08);
				const sh = worldP("upperarm_l");
				junction.set(0, sh.y + 0.15, mixed(0.59, 0.36, u));
				trunk.set(V(0, 1.52, 0.77), junction);
				for (const [side, s] of sides) {
					const target = V(
						s * mixed(0.105, 0.27, u),
						sh.y + 0.15,
						mixed(0.49, 0.12, u),
					);
					reach(side, target, V(s, 0.45, -0.6), V(0, 0.3, 1), V(0, 1, 0));
					cableTo(
						cables[s > 0 ? 0 : 1],
						heldPoint(side),
						worldQ("hand_" + side),
					);
				}
				if (weights) weights.position.y = 0.12 * u;
			},
		};
	}
	register(
		[
			[93, {}],
			[94, { band: true }],
		],
		facePull,
	);

	function uprightRow(o) {
		let bar,
			props = [];
		return {
			setup() {
				if (o.bar) bar = barbell(0.75);
				else props = [dumbbell(), dumbbell()];
				return camera();
			},
			draw(t) {
				const u = cycle(t);
				standing();
				const sh = worldP("upperarm_l");
				for (const [side, s] of sides) {
					const target = V(
						s * (o.bar ? 0.31 : mixed(0.25, 0.32, u)),
						mixed(0.83, sh.y - 0.12, u),
						0.16,
					);
					reach(side, target, V(s, 1, -0.12), V(0, -1, 0), V(1, 0, 0), 0.84);
					if (!bar) handProp(props[s > 0 ? 0 : 1], side);
				}
				if (bar) atBar(bar);
			},
		};
	}
	register(
		[
			[95, { bar: true }],
			[96, {}],
		],
		uprightRow,
	);

	return entries;
}
