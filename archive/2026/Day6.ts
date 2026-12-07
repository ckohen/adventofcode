export const useRawInput = false;

type Coordinate = { x: number; y: number };

function generateFullConnectionMap(lines: string[]) {
	const connectionMap = new Map<number, Set<number>>();
	for (const line of lines) {
		const [firstIdRaw, connectedIdsRaw] = line.split('-') as [string, string];
		const connectedIds = connectedIdsRaw.split(',').map(Number);
		const firstId = Number(firstIdRaw);
		let mapped = connectionMap.get(firstId);
		if (!mapped) {
			mapped = new Set();
			connectionMap.set(firstId, mapped);
		}
		for (const id of connectedIds) {
			mapped.add(id);
			let oppositeMap = connectionMap.get(id);
			if (!oppositeMap) {
				oppositeMap = new Set();
				connectionMap.set(id, oppositeMap);
			}
			oppositeMap.add(firstId);
		}
	}
	return connectionMap;
}

function findCenterNodes(connectionMap: Map<number, Set<number>>) {
	const distances = new Map<number, number>();
	const queue: number[] = [];

	for (const [id, connections] of connectionMap) {
		if (connections.size < 4) {
			distances.set(id, 0);
			queue.push(id);
		}
	}

	while (queue.length) {
		const currentId = queue.shift()!;
		const nextDistance = distances.get(currentId)! + 1;

		for (const neigborId of connectionMap.get(currentId)!) {
			if (distances.has(neigborId)) continue;
			distances.set(neigborId, nextDistance);
			queue.push(neigborId);
		}
	}

	const centerNodes: number[] = [];
	let greatestDistance = -1;

	for (const [id, distance] of distances) {
		if (distance > greatestDistance) {
			greatestDistance = distance;
			centerNodes.length = 0;
			centerNodes.push(id);
		} else if (distance === greatestDistance) {
			centerNodes.push(id);
		}
	}

	return { centerNodes, greatestDistance };
}

function distancesFrom(startId: number, connectionMap: Map<number, Set<number>>) {
	const distances = new Map<number, number>([[startId, 0]]);
	const queue = [startId];

	for (let head = 0; head < queue.length; head++) {
		const currentId = queue[head]!;
		const nextDistance = distances.get(currentId)! + 1;

		for (const neighborId of connectionMap.get(currentId)!) {
			if (distances.has(neighborId)) continue;
			distances.set(neighborId, nextDistance);
			queue.push(neighborId);
		}
	}

	return distances;
}

function getLogicalCoordinates(connectionMap: Map<number, Set<number>>) {
	const corners = [...connectionMap]
		.filter(([, connections]) => connections.size === 2)
		.map(([id]) => id);
	if (corners.length !== 4) {
		throw new Error(`Expected 4 grid corners, found ${corners.length}`);
	}

	const originId = corners[0]!;
	const fromOrigin = distancesFrom(originId, connectionMap);
	const otherCorners = corners.filter((id) => id !== originId);
	const diagonalId = otherCorners.reduce((farthestId, id) =>
		fromOrigin.get(id)! > fromOrigin.get(farthestId)! ? id : farthestId,
	);
	const sideCornerIds = otherCorners.filter((id) => id !== diagonalId);
	const sideCornerA = sideCornerIds[0]!;
	const sideCornerB = sideCornerIds[1]!;
	const sideLength = fromOrigin.get(sideCornerA)!;

	if (fromOrigin.get(sideCornerB) !== sideLength) {
		throw new Error('Expected a square grid');
	}

	const fromSideA = distancesFrom(sideCornerA, connectionMap);
	const fromSideB = distancesFrom(sideCornerB, connectionMap);
	const coordinates = new Map<number, Coordinate>();

	for (const id of connectionMap.keys()) {
		const originDistance = fromOrigin.get(id)!;
		const x = (originDistance + fromSideB.get(id)! - sideLength) / 2;
		const y = (originDistance + fromSideA.get(id)! - sideLength) / 2;
		coordinates.set(id, { x, y });
	}

	return coordinates;
}

function alignToKnownIds(
	logicalCoordinates: Map<number, Coordinate>,
	expectedCoordinates: Map<number, Coordinate>,
) {
	const anchorIds = [1, 2, 3] as const;
	const [id1, id2, id3] = anchorIds;
	const p1 = logicalCoordinates.get(id1)!;
	const p2 = logicalCoordinates.get(id2)!;
	const p3 = logicalCoordinates.get(id3)!;
	const q1 = expectedCoordinates.get(id1)!;
	const q2 = expectedCoordinates.get(id2)!;
	const q3 = expectedCoordinates.get(id3)!;

	for (const reflected of [false, true]) {
		const mirror = (point: Coordinate): Coordinate => ({
			x: reflected ? -point.x : point.x,
			y: point.y,
		});
		const mirroredP1 = mirror(p1);
		const mirroredP2 = mirror(p2);
		const sourceVector = {
			x: mirroredP2.x - mirroredP1.x,
			y: mirroredP2.y - mirroredP1.y,
		};
		const targetVector = { x: q2.x - q1.x, y: q2.y - q1.y };
		const sourceLength = Math.hypot(sourceVector.x, sourceVector.y);
		const targetLength = Math.hypot(targetVector.x, targetVector.y);
		if (sourceLength === 0 || targetLength === 0) continue;

		const scale = targetLength / sourceLength;
		const cos =
			(sourceVector.x * targetVector.x + sourceVector.y * targetVector.y) /
			(sourceLength * targetLength);
		const sin =
			(sourceVector.x * targetVector.y - sourceVector.y * targetVector.x) /
			(sourceLength * targetLength);

		const transform = (point: Coordinate): Coordinate => {
			const mirroredPoint = mirror(point);
			const dx = mirroredPoint.x - mirroredP1.x;
			const dy = mirroredPoint.y - mirroredP1.y;
			return {
				x: q1.x + scale * (dx * cos - dy * sin),
				y: q1.y + scale * (dx * sin + dy * cos),
			};
		};

		const fittedP3 = transform(p3);
		if (
			Math.abs(fittedP3.x - q3.x) < 1e-8 &&
			Math.abs(fittedP3.y - q3.y) < 1e-8
		) {
			return transform;
		}
	}

	throw new Error('IDs 1, 2, and 3 do not fit one scaled grid transform');
}

export async function part1(lines: string[]) {
	const map = generateFullConnectionMap(lines);
	const { centerNodes } = findCenterNodes(map);
	return centerNodes;
}

export async function part2(lines: string[]) {
	const targetId = 2026;
	const expectedCoordinates = new Map<number, Coordinate>([
		[1, { x: 47, y: 30 }],
		[2, { x: 29, y: 59 }],
		[3, { x: 56, y: 35 }],
	]);
	const map = generateFullConnectionMap(lines);
	const logicalCoordinates = getLogicalCoordinates(map);
	const transform = alignToKnownIds(logicalCoordinates, expectedCoordinates);
	const targetCoordinate = logicalCoordinates.get(targetId);
	if (!targetCoordinate) throw new Error(`Unknown target ID: ${targetId}`);

	const { x, y } = transform(targetCoordinate);
	const roundedX = Math.round(x);
	const roundedY = Math.round(y);
	if (Math.abs(x - roundedX) >= 1e-8 || Math.abs(y - roundedY) >= 1e-8) {
		throw new Error(`Target coordinate is not integral: (${x}, ${y})`);
	}
	return [roundedX, roundedY];
}
