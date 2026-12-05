/** Original motion cycles for the cardio section of the fixed catalog. */
export function createCardio(ctx) {
	const {
		T,
		V,
		Q,
		axisX,
		smooth,
		holder,
		equipment,
		bones,
		rest,
		reset,
		update,
		worldP,
		worldQ,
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
		dark,
		rubber,
		steel,
		teal,
		pad,
	} = ctx;
	const sides = [
		["l", 1, 0],
		["r", -1, 0.5],
	];
	const tau = Math.PI * 2;
	const camera = (
		target = V(0, 0.85, 0),
		half = 1.1,
		from = V(3.5, 1.8, 2.6),
	) => ({ target, half, from });
	function placeLink(mesh, a, b, r = 0.012) {
		const delta = b.clone().sub(a);
		mesh.position.copy(a).add(b).multiplyScalar(0.5);
		mesh.quaternion.setFromUnitVectors(V(0, 1, 0), delta.clone().normalize());
		mesh.scale.set(r, delta.length(), r);
	}
	function link(material = steel) {
		const mesh = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 12), material);
		mesh.castShadow = true;
		equipment.add(mesh);
		return mesh;
	}
	function cylinder(group, x, y, z, r, length, material) {
		return rod(
			group,
			V(x - length / 2, y, z),
			V(x + length / 2, y, z),
			r,
			material,
			32,
		);
	}
	function poseHand(
		side,
		target,
		pole = V(0, -1, 0),
		direction = V(0, 0, 1),
		curl = 0.7,
	) {
		armTo(side, target, pole, direction);
		handPose(side, direction);
		grip(side, curl);
	}
	function swingingArms(phase, walking = false) {
		for (const [side, s, offset] of sides) {
			const p = (phase + offset) % 1,
				swing = (walking ? 0.31 : 0.58) * -Math.cos(tau * p);
			const upper = V(
				s * 0.045,
				-0.24 * Math.cos(swing),
				0.24 * Math.sin(swing),
			);
			const lowerAngle = swing + (walking ? 0.24 : 1.49);
			const lower = V(
				-s * 0.025,
				-0.25 * Math.cos(lowerAngle),
				0.25 * Math.sin(lowerAngle),
			);
			arm(side, upper, lower);
			handPose(side, lower);
			grip(side, walking ? 0.24 : 0.48);
		}
	}
	function locomotion({
		walking = false,
		treadmill = false,
		incline = 0,
		trail = false,
	} = {}) {
		let belt = [];
		const rise = Math.sin(incline) * 1.02;
		const groundAt = (z) =>
			treadmill ? 0.146 + rise + z * Math.tan(incline) : trail ? 0.015 : 0;
		const stride = walking ? 0.2 : 0.27;
		const duration = walking ? 4 : 3,
			cycles = walking ? 3 : 4;
		const stance = walking ? 0.62 : 0.43;
		return {
			seconds: duration,
			setup() {
				belt = [];
				if (treadmill) {
					const base = new T.Group();
					equipment.add(base);
					base.rotation.x = -incline;
					base.position.y = 0.075 + rise;
					box(base, [0.78, 0.13, 2.04], [0, 0, 0], dark);
					box(base, [0.58, 0.015, 1.85], [0, 0.073, 0], rubber);
					for (const s of [-1, 1]) {
						box(base, [0.085, 0.038, 1.95], [s * 0.345, 0.066, 0], steel);
						rod(
							equipment,
							V(s * 0.36, groundAt(0.77), 0.77),
							V(s * 0.36, 1.03, 0.83),
							0.035,
							steel,
						);
						rod(
							equipment,
							V(s * 0.36, 1.03, 0.83),
							V(s * 0.36, 0.94, 0.36),
							0.025,
							rubber,
						);
					}
					box(equipment, [0.67, 0.16, 0.22], [0, 1.04, 0.85], dark);
					const display = box(
						equipment,
						[0.35, 0.025, 0.13],
						[0, 1.127, 0.85],
						teal,
					);
					display.rotation.x = 0.1;
					belt = Array.from({ length: 12 }, (_, i) =>
						box(
							base,
							[0.57, 0.002, 0.008],
							[0, 0.082, -0.9 + i * 0.15],
							mat("#343f42"),
						),
					);
				} else if (trail) {
					const ground = mat("#a4a899"),
						stone = mat("#6d7770");
					box(equipment, [1.28, 0.035, 2.5], [0, -0.0025, 0], ground);
					for (const [x, z, h] of [
						[-0.44, -0.6, 0.04],
						[0.41, 0.7, 0.035],
						[0.46, -0.7, 0.03],
						[-0.43, 0.4, 0.025],
					]) {
						const rock = new T.Mesh(
							new T.DodecahedronGeometry(h * 1.6, 0),
							stone,
						);
						rock.scale.set(1, 0.55, 1.3);
						rock.position.set(x, h * 0.2, z);
						equipment.add(rock);
					}
					belt = Array.from({ length: 10 }, (_, i) =>
						box(
							equipment,
							[0.03, 0.003, 0.09],
							[0.48, 0.001, -0.9 + i * 0.18],
							stone,
						),
					);
				} else {
					const marking = mat("#b6c1bc");
					belt = Array.from({ length: 10 }, (_, i) =>
						box(
							equipment,
							[0.035, 0.002, 0.1],
							[0.54, 0.001, -0.9 + i * 0.18],
							marking,
						),
					);
				}
				return camera(
					V(0, treadmill ? 0.94 : 0.84, 0),
					treadmill ? 1.25 : 1.05,
					V(3.65, 1.9, 1.4),
				);
			},
			draw(t) {
				reset();
				const phase = (t * cycles) % 1,
					bounce = (walking ? 0.008 : 0.017) * (1 - Math.cos(phase * 2 * tau));
				const lean = walking ? (incline ? 0.19 : 0.045) : trail ? 0.14 : 0.09;
				tiltPelvis(
					lean,
					V(0, (walking ? 0.872 : 0.84) + groundAt(0) + bounce, 0),
				);
				for (const [side, s, offset] of sides) {
					const p = (phase + offset) % 1;
					let z, y, angle;
					if (p < stance) {
						const k = p / stance;
						z = stride - 2 * stride * k;
						y = 0;
						angle = -0.12 + 0.37 * smooth(k);
					} else {
						const k = (p - stance) / (1 - stance);
						z = -stride + 2 * stride * smooth(k);
						y = (walking ? 0.12 : 0.27) * Math.sin(Math.PI * k);
						angle = 0.25 - 0.37 * smooth(k) - 0.2 * Math.sin(Math.PI * k);
					}
					y +=
						0.069 +
						groundAt(z) +
						Math.max(0, 0.14 * Math.sin(angle), -0.055 * Math.sin(angle));
					if (trail) y += 0.025 * Math.sin(tau * (p + offset)) ** 2;
					legs(side, V(s * 0.125, y, z), V(s * 0.06, 0, 1), angle - incline);
				}
				swingingArms(phase, walking);
				const spacing = treadmill ? 0.15 : 0.18,
					travel = treadmill ? 4.2 : 3.6;
				for (let i = 0; i < belt.length; i++)
					belt[i].position.z =
						-0.9 + ((((i * spacing - travel * t) % 1.8) + 1.8) % 1.8);
			},
		};
	}
	function bike(style) {
		const recumbent = style === "recumbent",
			air = style === "air",
			spin = style === "spin";
		let pedals = [],
			crankArms = [],
			handles = [],
			fan;
		const center = V(0, recumbent ? 0.39 : 0.35, recumbent ? 0.43 : 0.23);
		const seat = V(0, recumbent ? 0.46 : 0.83, recumbent ? -0.19 : -0.11);
		const crankRadius = recumbent ? 0.145 : 0.15;
		return {
			seconds: 3,
			setup() {
				pedals = [];
				crankArms = [];
				handles = [];
				for (const z of [-0.55, 0.62])
					box(equipment, [0.7, 0.075, 0.14], [0, 0.045, z], dark);
				rod(equipment, V(0, 0.1, -0.55), V(0, 0.1, 0.62), 0.045, steel);
				if (recumbent) {
					rod(equipment, V(0, 0.12, -0.31), V(0, 0.42, -0.31), 0.04, steel);
					box(equipment, [0.41, 0.09, 0.38], [0, seat.y, seat.z], pad);
					const back = box(
						equipment,
						[0.4, 0.47, 0.085],
						[0, 0.72, -0.43],
						pad,
					);
					back.rotation.x = -0.3;
					rod(equipment, V(0, 0.12, 0.25), center, 0.055, steel);
				} else {
					rod(
						equipment,
						V(0, 0.14, -0.14),
						V(0, seat.y - 0.04, seat.z),
						0.04,
						steel,
					);
					box(equipment, [0.26, 0.07, 0.31], [0, seat.y, seat.z], pad);
					rod(equipment, V(0, 0.16, 0.2), V(0, 0.76, 0.42), 0.04, steel);
					rod(
						equipment,
						V(0, 0.76, 0.42),
						V(0, spin ? 1.02 : 1.15, 0.45),
						0.035,
						steel,
					);
				}
				cylinder(equipment, 0, center.y, center.z, 0.115, 0.17, dark);
				const wheelRadius = air ? 0.31 : spin ? 0.24 : 0.2;
				const wheelCenter = V(0, wheelRadius + 0.12, 0.62);
				fan = new T.Group();
				equipment.add(fan);
				fan.position.copy(wheelCenter);
				cylinder(fan, 0, 0, 0, wheelRadius, 0.13, rubber);
				if (air) {
					cylinder(fan, 0, 0, 0, wheelRadius * 0.92, 0.14, steel);
					for (let n = 0; n < 8; n++) {
						const a = (n * tau) / 8;
						rod(
							fan,
							V(0, 0, 0),
							V(
								0,
								wheelRadius * 0.87 * Math.cos(a),
								wheelRadius * 0.87 * Math.sin(a),
							),
							0.025,
							dark,
							8,
						);
					}
				}
				for (const [side, s] of sides) {
					pedals.push(
						box(
							equipment,
							[0.14, 0.045, 0.17],
							[s * 0.22, center.y, center.z],
							rubber,
						),
					);
					crankArms.push(link(steel));
					if (recumbent) {
						rod(
							equipment,
							V(s * 0.19, 0.45, -0.4),
							V(s * 0.29, 0.64, -0.32),
							0.028,
							steel,
						);
						handles.push(
							rod(
								equipment,
								V(s * 0.29, 0.64, -0.4),
								V(s * 0.29, 0.64, -0.24),
								0.025,
								rubber,
							),
						);
					} else if (air) {
						handles.push(link(steel));
					} else {
						const y = spin ? 1.03 : 1.15,
							z = spin ? 0.49 : 0.44;
						rod(equipment, V(0, y, 0.45), V(s * 0.27, y, z), 0.025, steel);
						handles.push(
							rod(
								equipment,
								V(s * 0.27, y, z - 0.11),
								V(s * 0.27, y, z + 0.11),
								0.024,
								rubber,
							),
						);
					}
				}
				if (!recumbent && !air) {
					const console = box(
						equipment,
						[0.32, 0.05, 0.18],
						[0, spin ? 1.07 : 1.21, 0.54],
						dark,
					);
					console.rotation.x = 0.2;
				}
				return camera(V(0, 0.84, 0.08), 1.12, V(3.55, 1.65, 1.55));
			},
			draw(t) {
				reset();
				const phase = t * 3 * tau;
				const hip = V(0, seat.y + 0.1, seat.z);
				tiltPelvis(recumbent ? -0.48 : spin ? 0.36 : air ? 0.15 : 0.12, hip);
				for (let i = 0; i < 2; i++) {
					const [side, s] = sides[i],
						a = phase + (i ? Math.PI : 0);
					const pedal = V(
						s * 0.19,
						center.y + crankRadius * Math.cos(a),
						center.z + crankRadius * Math.sin(a),
					);
					pedals[i].position.copy(pedal);
					placeLink(
						crankArms[i],
						V(s * 0.12, center.y, center.z),
						pedal,
						0.024,
					);
					legs(
						side,
						pedal.clone().add(V(0, 0.065, -0.025)),
						V(s * 0.07, 0, 1),
						0.12 * Math.sin(a),
					);
					let target;
					if (recumbent) target = V(s * 0.29, 0.64, -0.34);
					else if (air) {
						target = V(s * 0.26, 1.17, 0.43 + 0.16 * Math.cos(a));
						placeLink(handles[i], V(s * 0.26, 0.42, 0.6), target, 0.025);
					} else target = V(s * 0.27, spin ? 1.03 : 1.15, spin ? 0.48 : 0.43);
					poseHand(side, target, V(s * 0.15, -1, 0), V(0, 0, 1), 0.63);
				}
				fan.rotation.x = -phase * (air ? 2 : 1);
			},
		};
	}
	function stepping(kind) {
		const elliptical = kind === "elliptical",
			stairs = kind === "stairs",
			gymStairs = kind === "stair-machine";
		let platforms = [],
			supports = [],
			movingHandles = [],
			stepMeshes = [];
		return {
			seconds: 4,
			setup() {
				platforms = [];
				supports = [];
				movingHandles = [];
				stepMeshes = [];
				if (stairs || gymStairs) {
					for (let n = 0; n < 6; n++)
						stepMeshes.push(
							box(
								equipment,
								[0.74, 0.15, 0.29],
								[0, 0.075 + n * 0.16, -0.65 + n * 0.28],
								n % 2 ? dark : pad,
							),
						);
					if (gymStairs) {
						for (const s of [-1, 1]) {
							rod(
								equipment,
								V(s * 0.42, 0.1, -0.55),
								V(s * 0.42, 1.48, 0.73),
								0.036,
								steel,
							);
							rod(
								equipment,
								V(s * 0.42, 1.48, 0.73),
								V(s * 0.42, 1.28, 0.17),
								0.025,
								rubber,
							);
						}
						box(equipment, [0.78, 0.15, 0.21], [0, 1.48, 0.76], dark);
					}
				} else {
					box(
						equipment,
						[0.75, 0.14, elliptical ? 1.65 : 1.0],
						[0, 0.07, 0],
						dark,
					);
					cylinder(
						equipment,
						0,
						0.26,
						0.55,
						elliptical ? 0.27 : 0.13,
						0.37,
						rubber,
					);
					for (const [side, s] of sides) {
						platforms.push(
							box(equipment, [0.19, 0.055, 0.35], [s * 0.22, 0.24, 0], pad),
						);
						supports.push(link());
						if (elliptical) movingHandles.push(link(rubber));
					}
					if (elliptical) {
						rod(equipment, V(0, 0.16, 0.55), V(0, 1.22, 0.62), 0.045, steel);
						box(equipment, [0.32, 0.085, 0.19], [0, 1.24, 0.62], teal);
					}
				}
				return camera(
					V(0, stairs || gymStairs ? 1.17 : 1.0, 0.05),
					1.45,
					V(3.6, 1.8, 2.0),
				);
			},
			draw(t) {
				reset();
				const phase = (t * 3) % 1;
				if (stairs || gymStairs) {
					const rise = 0.18,
						run = 0.29,
						centerY = 0.46;
					tiltPelvis(
						0.14,
						V(0, centerY + 0.83 + 0.025 * Math.cos(phase * 2 * tau), 0),
					);
					for (const [side, s, offset] of sides) {
						const p = (phase + offset) % 1;
						const k = p < 0.5 ? p / 0.5 : (p - 0.5) / 0.5;
						const z = p < 0.5 ? 0.22 - 0.44 * k : -0.22 + 0.44 * smooth(k);
						const y =
							centerY +
							(z * rise) / run +
							(p < 0.5 ? 0 : 0.13 * Math.sin(Math.PI * k));
						legs(side, V(s * 0.125, y + 0.069, z), V(s * 0.05, 0, 1));
					}
					for (let i = 0; i < stepMeshes.length; i++) {
						const n = (i - phase * 2 + 6) % 6;
						const height = 0.15 + n * rise;
						stepMeshes[i].scale.y = height / 0.15;
						stepMeshes[i].position.set(0, height / 2, -0.72 + n * run);
					}
					swingingArms(phase, true);
					return;
				}
				tiltPelvis(
					elliptical ? 0.08 : 0.1,
					V(0, 1.03 + 0.018 * Math.cos(phase * 2 * tau), 0),
				);
				for (let i = 0; i < 2; i++) {
					const [side, s, offset] = sides[i],
						a = tau * (phase + offset);
					const z = elliptical ? 0.31 * Math.cos(a) : 0;
					const y = elliptical
						? 0.23 + 0.075 * Math.sin(a)
						: 0.18 + (0.14 * (1 + Math.sin(a))) / 2;
					const pedal = V(s * 0.18, y, z);
					platforms[i].position.copy(pedal);
					placeLink(supports[i], V(s * 0.18, 0.22, 0.55), pedal, 0.03);
					legs(side, pedal.clone().add(V(0, 0.065, -0.035)), V(s * 0.06, 0, 1));
					if (elliptical) {
						const target = V(s * 0.24, 1.25, 0.34 - 0.18 * Math.cos(a));
						placeLink(movingHandles[i], V(s * 0.24, 0.39, 0.52), target, 0.026);
						poseHand(side, target, V(s * 0.08, -1, 0), V(0, 0, 1), 0.65);
					} else {
						arm(side, V(s * 0.04, -1, 0.075), V(0, -1, 0.15));
						handPose(side, V(0, -1, 0.15));
						grip(side, 0.15);
					}
				}
			},
		};
	}
	function rowing() {
		let seat, handle, cable;
		return {
			seconds: 4,
			setup() {
				box(equipment, [0.48, 0.1, 1.6], [0, 0.19, -0.31], steel);
				for (const z of [-1.0, 0.45])
					box(equipment, [0.65, 0.085, 0.17], [0, 0.05, z], dark);
				seat = box(equipment, [0.39, 0.075, 0.29], [0, 0.34, 0], pad);
				cylinder(equipment, 0, 0.43, 0.82, 0.33, 0.3, dark);
				rod(equipment, V(0, 0.14, 0.65), V(0, 0.71, 0.68), 0.035, steel);
				box(equipment, [0.3, 0.09, 0.15], [0, 0.75, 0.68], teal);
				for (const s of [-1, 1]) {
					const foot = box(
						equipment,
						[0.18, 0.07, 0.3],
						[s * 0.16, 0.25, 0.47],
						pad,
					);
					foot.rotation.x = -0.57;
				}
				handle = rod(equipment, V(-0.24, 0, 0), V(0.24, 0, 0), 0.019, rubber);
				cable = link(rubber);
				return camera(V(0, 0.7, -0.04), 0.99, V(3.7, 1.7, 1.3));
			},
			draw(t) {
				reset();
				const drive = (1 - Math.cos(tau * t)) / 2;
				const hip = V(0, 0.46, 0.12 - 0.42 * drive);
				tiltPelvis(0.32 - 0.48 * drive, hip);
				seat.position.z = hip.z;
				const handleCenter = V(0, 0.83 + 0.04 * drive, 0.57 - 0.66 * drive);
				handle.position.copy(handleCenter);
				placeLink(cable, V(0, 0.43, 0.67), handleCenter, 0.007);
				for (const [side, s] of sides) {
					legs(side, V(s * 0.15, 0.32, 0.46), V(s * 0.07, 1, 0.25), -0.36);
					poseHand(
						side,
						handleCenter.clone().add(V(s * 0.18, 0, -0.02)),
						V(s * 0.28, -0.2, -1),
						V(0, 0, 1),
						0.75,
					);
				}
			},
		};
	}
	function skiing() {
		let cords = [],
			grips = [];
		return {
			seconds: 3,
			setup() {
				cords = [];
				grips = [];
				box(equipment, [0.8, 0.07, 0.35], [0, 0.04, 0.6], dark);
				for (const s of [-1, 1]) {
					rod(
						equipment,
						V(s * 0.35, 0.08, 0.65),
						V(s * 0.35, 2.12, 0.65),
						0.034,
						steel,
					);
					grips.push(
						rod(equipment, V(-0.04, 0, 0), V(0.04, 0, 0), 0.024, rubber),
					);
					cords.push(link(rubber));
				}
				rod(equipment, V(-0.35, 2.12, 0.65), V(0.35, 2.12, 0.65), 0.035, steel);
				box(equipment, [0.44, 0.38, 0.29], [0, 0.27, 0.65], dark);
				box(equipment, [0.27, 0.09, 0.12], [0, 1.12, 0.65], teal);
				return camera(V(0, 1.04, 0.28), 1.26, V(3.55, 1.75, 2.4));
			},
			draw(t) {
				reset();
				const pull = (1 - Math.cos(tau * t)) / 2;
				tiltPelvis(0.1 + 0.55 * pull, V(0, 0.89 - 0.13 * pull, -0.11 * pull));
				for (let i = 0; i < 2; i++) {
					const [side, s] = sides[i];
					legs(side, rest.get("foot_" + side).worldP, V(s * 0.12, 0, 1));
					const target = V(s * 0.22, 1.76 - 0.99 * pull, 0.36 - 0.22 * pull);
					poseHand(side, target, V(s * 0.2, -0.25, -1), V(0, -0.35, 1), 0.75);
					grips[i].position.copy(worldP("hand_" + side));
					placeLink(cords[i], V(s * 0.3, 2.1, 0.65), grips[i].position, 0.007);
				}
			},
		};
	}
	function waterScene() {
		const water = mat("#4aa6c6", 0.2);
		water.transparent = true;
		water.opacity = 0.33;
		water.depthWrite = false;
		const surface = new T.Mesh(new T.PlaneGeometry(4.5, 3.7), water);
		surface.rotation.x = -Math.PI / 2;
		surface.userData.frameIgnore = true;
		equipment.add(surface);
		return surface;
	}
	function swimming() {
		let water;
		return {
			seconds: 4,
			setup() {
				water = waterScene();
				water.position.y = 0.22;
				return camera(V(0, 0.24, 0.88), 0.96, V(3.7, 2.0, 1.7));
			},
			draw(t) {
				reset(Math.PI / 2, 0.31, 0);
				const phase = (t * 2) % 1,
					roll = 0.18 * Math.sin(tau * phase);
				holder.rotation.z = roll;
				update();
				for (const [side, s, offset] of sides) {
					const p = (phase + offset) % 1,
						a = tau * p;
					// Opposite arms alternate catch/pull under the body and high recovery.
					const upper = V(
						s * (0.15 + 0.16 * Math.sin(a) ** 2),
						0.17 * Math.sin(a),
						0.26 * Math.cos(a),
					);
					const lower = V(
						-s * 0.055,
						0.2 * Math.sin(a - 0.26),
						0.26 * Math.cos(a - 0.26),
					);
					arm(side, upper, lower);
					handPose(side, lower);
					grip(side, 0.06);
					const kick = Math.sin(tau * (phase * 3 + offset));
					orient("thigh_" + side, V(s * 0.035, 0.06 * kick, -1));
					orient("calf_" + side, V(s * 0.035, 0.16 * kick - 0.08, -1));
					orient("foot_" + side, V(s * 0.025, -0.04, -1));
				}
				setWorldQ(
					"head",
					Q()
						.setFromAxisAngle(V(0, 0, 1), 0.34 * Math.sin(tau * phase))
						.multiply(baseQ("head")),
				);
			},
		};
	}
	function aquajog() {
		let water, belt;
		return {
			seconds: 4,
			setup() {
				water = waterScene();
				water.position.y = 0.98;
				belt = box(equipment, [0.36, 0.13, 0.21], [0, 0.92, 0], teal);
				return camera(V(0, 0.98, 0), 1.05, V(3.2, 1.1, 3.2));
			},
			draw(t) {
				reset();
				const phase = (t * 3) % 1;
				tiltPelvis(0.015, V(0, 1.05 + 0.025 * Math.sin(tau * phase), 0));
				belt.position.copy(worldP("pelvis"));
				belt.position.y += 0.05;
				for (const [side, s, offset] of sides) {
					const p = (phase + offset) % 1,
						a = tau * p;
					const lift = Math.max(0, Math.sin(a));
					legs(
						side,
						V(s * 0.125, 0.26 + 0.28 * lift, 0.29 * Math.cos(a)),
						V(s * 0.075, 0, 1),
					);
				}
				swingingArms(phase, false);
			},
		};
	}
	function jacks() {
		return {
			seconds: 3,
			setup: () => camera(V(0, 0.96, 0), 1.16, V(2.2, 1.1, 4.1)),
			draw(t) {
				reset();
				const phase = (t * 2) % 1;
				const open = (1 - Math.cos(tau * phase)) / 2;
				const jump = 0.16 * Math.sin(Math.PI * ((phase * 2) % 1)) ** 2;
				tiltPelvis(0, V(0, 0.89 + jump - 0.06 * open, 0));
				for (const [side, s] of sides) {
					legs(
						side,
						V(s * (0.14 + 0.25 * open), 0.069 + jump, 0),
						V(s * 0.2, 0, 1),
					);
					const angle = 0.07 + (Math.PI - 0.18) * open;
					const direction = V(s * Math.sin(angle), -Math.cos(angle), 0.04);
					arm(side, direction, direction);
					handPose(side, direction);
					grip(side, 0.03);
				}
			},
		};
	}
	function highKnees() {
		return {
			seconds: 3,
			setup: () => camera(V(0, 0.91, 0), 1.1, V(3.4, 1.4, 2.2)),
			draw(t) {
				reset();
				const phase = (t * 4) % 1;
				tiltPelvis(
					0.08,
					V(0, 0.87 + 0.045 * (1 - Math.cos(2 * tau * phase)), 0),
				);
				for (const [side, s, offset] of sides) {
					const p = (phase + offset) % 1;
					const lift = Math.max(0, Math.sin(tau * p));
					legs(
						side,
						V(s * 0.13, 0.069 + 0.48 * lift, 0.04 + 0.24 * lift),
						V(s * 0.07, 0, 1),
					);
				}
				swingingArms(phase);
			},
		};
	}
	return {
		281: locomotion(),
		283: locomotion({ walking: true }),
		284: locomotion({ walking: true, treadmill: true }),
		285: locomotion({ walking: true, treadmill: true, incline: 0.15 }),
		286: locomotion({ trail: true }),
		287: stepping("stairs"),
		288: bike("upright"),
		289: bike("recumbent"),
		290: bike("spin"),
		291: bike("air"),
		292: stepping("elliptical"),
		293: stepping("stepper"),
		294: stepping("stair-machine"),
		295: rowing(),
		296: skiing(),
		297: swimming(),
		298: aquajog(),
		299: jacks(),
		300: highKnees(),
	};
}
