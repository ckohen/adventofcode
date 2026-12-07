import { init, killThreads } from 'z3-solver';

export const useRawInput = false;

const enum PointType {
	Exact,
	Relative,
	Between,
	BetweenEdge,
}

interface PointBase {
	type: PointType;
}

interface PointExact extends PointBase {
	type: PointType.Exact;
	x: number;
	y: number;
}

interface PointRelative extends PointBase {
	type: PointType.Relative;
	xOffset: number;
	yOffset: number;
	relativeTo: string;
}

interface PointBetween extends PointBase {
	type: PointType.Between;
	point1: string;
	point2: string;
}

interface PointBetweenEdge extends PointBase {
	type: PointType.BetweenEdge;
	midPoint: string;
	oppositeEdge: string;
}

type Point = PointExact | PointRelative | PointBetween | PointBetweenEdge;

function parseInput(lines: string[]) {
	const map = new Map<string, Point[]>();
	for (const line of lines) {
		const splitLine = line.split(' ');
		const type =
			splitLine[2] === 'at' ? PointType.Exact : splitLine[2] === 'between' ? PointType.Between : PointType.Relative;
		let point: Point;
		switch (type) {
			case PointType.Exact: {
				const [x, y] = splitLine[3]!.split(',').map(Number) as [number, number];
				point = { type, x, y };
				break;
			}
			case PointType.Relative: {
				const [xOffset, yOffset] = splitLine[2]!.split(',').map(Number) as [number, number];
				point = { type, xOffset, yOffset, relativeTo: splitLine[4]! };
				break;
			}
			case PointType.Between: {
				point = { type, point1: splitLine[3]!, point2: splitLine[5]! };
				break;
			}
		}
		let existing = map.get(splitLine[0]!);
		if (!existing) {
			existing = [];
			map.set(splitLine[0]!, existing);
		}
		existing.push(point);
		// Reverse map
		if (point.type === PointType.Relative) {
			const reversePoint: Point = {
				type: PointType.Relative,
				xOffset: -point.xOffset,
				yOffset: -point.yOffset,
				relativeTo: splitLine[0]!,
			};
			let existingReverse = map.get(point.relativeTo);
			if (!existingReverse) {
				existingReverse = [];
				map.set(point.relativeTo, existingReverse);
			}
			existingReverse.push(reversePoint);
		}

		// Reverse edges
		if (point.type === PointType.Between) {
			const oppositeEdge1: Point = {
				type: PointType.BetweenEdge,
				midPoint: splitLine[0]!,
				oppositeEdge: point.point2,
			};
			const oppositeEdge2: Point = {
				type: PointType.BetweenEdge,
				midPoint: splitLine[0]!,
				oppositeEdge: point.point1,
			};
			let existing1 = map.get(point.point1);
			if (!existing1) {
				existing1 = [];
				map.set(point.point1, existing1);
			}
			existing1.push(oppositeEdge1);
			let existing2 = map.get(point.point2);
			if (!existing2) {
				existing2 = [];
				map.set(point.point2, existing2);
			}
			existing2.push(oppositeEdge2);
		}
	}
	return map;
}

async function solveTarget(lines: string[], target: string): Promise<[number, number] | undefined> {
	const map = parseInput(lines);
	const api = await init();

	try {
		const { Context } = api;
		const { Real, Solver, isRealVal } = Context('coordinates');
		const names = [...map.keys()];
		const nameToIndex = new Map(names.map((name, index) => [name, index] as const));
		const xVariables = names.map((_, index) => Real.const(`x_${index}`));
		const yVariables = names.map((_, index) => Real.const(`y_${index}`));
		const x = (name: string) => xVariables[nameToIndex.get(name)!]!;
		const y = (name: string) => yVariables[nameToIndex.get(name)!]!;
		const solver = new Solver();

		for (const [name, points] of map) {
			for (const point of points) {
				if (point.type === PointType.Exact) {
					solver.add(x(name).eq(Real.val(point.x)), y(name).eq(Real.val(point.y)));
				} else if (point.type === PointType.Relative) {
					solver.add(
						x(name).eq(x(point.relativeTo).add(point.xOffset)),
						y(name).eq(y(point.relativeTo).add(point.yOffset)),
					);
				} else if (point.type === PointType.Between) {
					solver.add(
						x(name).mul(2).eq(x(point.point1).add(x(point.point2))),
						y(name).mul(2).eq(y(point.point1).add(y(point.point2))),
					);
				} else {
					solver.add(
						x(name).add(x(point.oppositeEdge)).eq(x(point.midPoint).mul(2)),
						y(name).add(y(point.oppositeEdge)).eq(y(point.midPoint).mul(2)),
					);
				}
			}
		}

		if ((await solver.check()) !== 'sat') return undefined;

		const targetX = x(target);
		const targetY = y(target);
		const model = solver.model();
		const xValue = model.eval(targetX);
		const yValue = model.eval(targetY);
		if (!isRealVal(xValue) || !isRealVal(yValue)) return undefined;

		solver.push();
		solver.add(targetX.neq(xValue));
		const xIsUnique = (await solver.check()) === 'unsat';
		solver.pop();

		solver.push();
		solver.add(targetY.neq(yValue));
		const yIsUnique = (await solver.check()) === 'unsat';
		solver.pop();

		if (!xIsUnique || !yIsUnique) return undefined;
		return [xValue.asNumber(), yValue.asNumber()];
	} finally {
		await killThreads(api.em);
	}
}

export async function part1(lines: string[]) {
	return solveTarget(lines, 'SHOVEL');
}

export async function part2(lines: string[]) {
	return solveTarget(lines, 'X');
}
