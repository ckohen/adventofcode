export const useRawInput = false;

const enum Tile {
	Path = '.',
	Crystal = '#',
	Robot = '@',
	Shelter = 'S',
}

const enum Direction {
	Null,
	Up,
	Down,
	Left,
	Right,
}

const directions = [
	{ dir: Direction.Up, fromDir: Direction.Down, rowOffset: -1, colOffset: 0 },
	{ dir: Direction.Down, fromDir: Direction.Up, rowOffset: 1, colOffset: 0 },
	{ dir: Direction.Left, fromDir: Direction.Right, rowOffset: 0, colOffset: -1 },
	{ dir: Direction.Right, fromDir: Direction.Left, rowOffset: 0, colOffset: 1 },
] as const;

interface Position {
	row: number;
	col: number;
	from: Direction;
}

function getRegionShortestPaths(region: Tile[][]) {
	const queue: { positions: Position[]; moves: number }[] = [];
	// Seed
	const seedPositions: Position[] = [];
	for (const [rowIndex, row] of region.entries()) {
		for (const [colIndex, tile] of row.entries()) {
			if (tile === Tile.Robot) {
				seedPositions.push({ row: rowIndex, col: colIndex, from: Direction.Null });
			}
		}
	}
	queue.push({ positions: seedPositions, moves: 0 });
	// Process
	while (queue.length) {
		const { positions: currentPositions, moves: currentMoves } = queue.shift()!;
		if (currentPositions.length === 0) return currentMoves;
		const potentialNextMoves: Position[][] = [];
		let foundDefiniteNextMove = false;
		const position = currentPositions.shift()!;
		const { row, col, from } = position;
		for (const direction of directions) {
			if (region[row + direction.rowOffset]?.[col + direction.colOffset] === Tile.Shelter) {
				queue.push({ positions: currentPositions, moves: currentMoves + 1 });
				foundDefiniteNextMove = true;
				break;
			}
			if (region[row + direction.rowOffset]?.[col + direction.colOffset] === Tile.Path && from !== direction.dir) {
				const nextPositions = [
					{
						row: row + direction.rowOffset,
						col: col + direction.colOffset,
						from: direction.fromDir,
					},
					...currentPositions,
				];
				potentialNextMoves.push(nextPositions);
			}
		}

		if (foundDefiniteNextMove) continue;
		for (const nextPositions of potentialNextMoves) {
			queue.push({ positions: nextPositions, moves: currentMoves + 1 });
		}
	}
	throw new Error('No path to all shelters found');
}

interface RobotAutomaton {
	cells: number[];
	start: number;
	isShelter: Uint8Array;
	transitions: Int32Array;
	predecessors: number[][];
}

function buildRobotAutomaton(region: Tile[][], startRow: number, startCol: number): RobotAutomaton {
	const width = region[0]!.length;
	const startCell = startRow * width + startCol;
	const cells = [startCell];
	const localIndex = new Map<number, number>([[startCell, 0]]);

	for (let head = 0; head < cells.length; head++) {
		const cell = cells[head]!;
		const row = Math.floor(cell / width);
		const col = cell % width;
		for (const direction of directions) {
			const nextRow = row + direction.rowOffset;
			const nextCol = col + direction.colOffset;
			const nextTile = region[nextRow]?.[nextCol];
			if (nextTile === undefined || nextTile === Tile.Crystal) continue;
			const nextCell = nextRow * width + nextCol;
			if (localIndex.has(nextCell)) continue;
			localIndex.set(nextCell, cells.length);
			cells.push(nextCell);
		}
	}

	const transitions = new Int32Array(cells.length * directions.length);
	const predecessors = Array.from({ length: cells.length * directions.length }, () => [] as number[]);
	const isShelter = new Uint8Array(cells.length);

	for (let localCell = 0; localCell < cells.length; localCell++) {
		const cell = cells[localCell]!;
		const row = Math.floor(cell / width);
		const col = cell % width;
		isShelter[localCell] = region[row]![col] === Tile.Shelter ? 1 : 0;

		for (const [directionIndex, direction] of directions.entries()) {
			const nextRow = row + direction.rowOffset;
			const nextCol = col + direction.colOffset;
			const nextTile = region[nextRow]?.[nextCol];
			const nextLocalCell =
				nextTile === undefined || nextTile === Tile.Crystal
					? localCell
					: localIndex.get(nextRow * width + nextCol)!;
			transitions[localCell * directions.length + directionIndex] = nextLocalCell;
			predecessors[nextLocalCell * directions.length + directionIndex]!.push(localCell);
		}
	}

	return { cells, start: 0, isShelter, transitions, predecessors };
}

function buildPairDistances(first: RobotAutomaton, second: RobotAutomaton) {
	const firstSize = first.cells.length;
	const secondSize = second.cells.length;
	const distances = new Int32Array(firstSize * secondSize);
	distances.fill(-1);
	const queue = new Int32Array(distances.length);
	let head = 0;
	let tail = 0;

	for (let firstCell = 0; firstCell < firstSize; firstCell++) {
		if (!first.isShelter[firstCell]) continue;
		for (let secondCell = 0; secondCell < secondSize; secondCell++) {
			if (!second.isShelter[secondCell] || first.cells[firstCell] === second.cells[secondCell]) continue;
			const goal = firstCell * secondSize + secondCell;
			distances[goal] = 0;
			queue[tail++] = goal;
		}
	}

	while (head < tail) {
		const state = queue[head++]!;
		const firstCell = Math.floor(state / secondSize);
		const secondCell = state % secondSize;
		const nextDistance = distances[state]! + 1;

		for (let direction = 0; direction < directions.length; direction++) {
			const firstPredecessors = first.predecessors[firstCell * directions.length + direction]!;
			const secondPredecessors = second.predecessors[secondCell * directions.length + direction]!;
			for (const firstPrevious of firstPredecessors) {
				for (const secondPrevious of secondPredecessors) {
					const previousState = firstPrevious * secondSize + secondPrevious;
					if (distances[previousState] !== -1) continue;
					distances[previousState] = nextDistance;
					queue[tail++] = previousState;
				}
			}
		}
	}

	return distances;
}

function buildSingleDistances(robot: RobotAutomaton) {
	const distances = new Int32Array(robot.cells.length);
	distances.fill(-1);
	const queue = new Int32Array(robot.cells.length);
	let head = 0;
	let tail = 0;

	for (let cell = 0; cell < robot.cells.length; cell++) {
		if (!robot.isShelter[cell]) continue;
		distances[cell] = 0;
		queue[tail++] = cell;
	}

	while (head < tail) {
		const cell = queue[head++]!;
		const nextDistance = distances[cell]! + 1;
		for (let direction = 0; direction < directions.length; direction++) {
			for (const previous of robot.predecessors[cell * directions.length + direction]!) {
				if (distances[previous] !== -1) continue;
				distances[previous] = nextDistance;
				queue[tail++] = previous;
			}
		}
	}
	return distances;
}

interface SearchNode {
	positions: number[];
	moves: number;
	priority: number;
	key: string;
}

function isHigherPriority(first: SearchNode, second: SearchNode) {
	return first.priority < second.priority || (first.priority === second.priority && first.moves > second.moves);
}

function pushSearchNode(heap: SearchNode[], node: SearchNode) {
	heap.push(node);
	let index = heap.length - 1;
	while (index > 0) {
		const parent = Math.floor((index - 1) / 2);
		if (isHigherPriority(heap[parent]!, node)) break;
		heap[index] = heap[parent]!;
		index = parent;
	}
	heap[index] = node;
}

function popSearchNode(heap: SearchNode[]) {
	const first = heap[0];
	const last = heap.pop();
	if (!first || !last || heap.length === 0) return first;

	let index = 0;
	while (true) {
		const left = index * 2 + 1;
		if (left >= heap.length) break;
		const right = left + 1;
		const child = right < heap.length && isHigherPriority(heap[right]!, heap[left]!) ? right : left;
		if (isHigherPriority(last, heap[child]!)) break;
		heap[index] = heap[child]!;
		index = child;
	}
	heap[index] = last;
	return first;
}

function getRegionShortestPathsBroadcast(region: Tile[][]) {
	const starts: Position[] = [];
	for (const [row, fullRow] of region.entries()) {
		for (const [col, tile] of fullRow.entries()) {
			if (tile === Tile.Robot) starts.push({ row, col, from: Direction.Null });
		}
	}
	const robots = starts.map((start) => buildRobotAutomaton(region, start.row, start.col));
	const pairDistances: { first: number; second: number; distances: Int32Array; secondSize: number }[] = [];
	for (let first = 0; first < robots.length; first++) {
		for (let second = first + 1; second < robots.length; second++) {
			pairDistances.push({
				first,
				second,
				distances: buildPairDistances(robots[first]!, robots[second]!),
				secondSize: robots[second]!.cells.length,
			});
		}
	}
	const singleDistances = robots.length === 1 ? buildSingleDistances(robots[0]!) : undefined;

	const heuristic = (positions: number[]) => {
		if (singleDistances) return singleDistances[positions[0]!]!;
		let lowerBound = 0;
		for (const pair of pairDistances) {
			const distance = pair.distances[positions[pair.first]! * pair.secondSize + positions[pair.second]!]!;
			if (distance < 0) return Number.POSITIVE_INFINITY;
			lowerBound = Math.max(lowerBound, distance);
		}
		return lowerBound;
	};
	const isGoal = (positions: number[]) => {
		const shelters = new Set<number>();
		for (let robot = 0; robot < positions.length; robot++) {
			const localPosition = positions[robot]!;
			const automaton = robots[robot]!;
			if (!automaton.isShelter[localPosition]) return false;
			const shelterCell = automaton.cells[localPosition]!;
			if (shelters.has(shelterCell)) return false;
			shelters.add(shelterCell);
		}
		return true;
	};

	const initialPositions = robots.map((robot) => robot.start);
	const initialKey = initialPositions.join(',');
	const initialHeuristic = heuristic(initialPositions);
	if (!Number.isFinite(initialHeuristic)) throw new Error('No path to all shelters found');
	const heap: SearchNode[] = [];
	pushSearchNode(heap, {
		positions: initialPositions,
		moves: 0,
		priority: initialHeuristic,
		key: initialKey,
	});
	const bestMoves = new Map([[initialKey, 0]]);

	while (heap.length) {
		const current = popSearchNode(heap)!;
		if (bestMoves.get(current.key) !== current.moves) continue;
		if (isGoal(current.positions)) return current.moves;

		for (let direction = 0; direction < directions.length; direction++) {
			const nextPositions = current.positions.map(
				(position, robot) => robots[robot]!.transitions[position * directions.length + direction]!,
			);
			if (nextPositions.every((position, robot) => position === current.positions[robot])) continue;
			const nextMoves = current.moves + 1;
			const key = nextPositions.join(',');
			if ((bestMoves.get(key) ?? Number.POSITIVE_INFINITY) <= nextMoves) continue;
			const remainingEstimate = heuristic(nextPositions);
			if (!Number.isFinite(remainingEstimate)) continue;
			bestMoves.set(key, nextMoves);
			pushSearchNode(heap, {
				positions: nextPositions,
				moves: nextMoves,
				priority: nextMoves + remainingEstimate,
				key,
			});
		}
	}
	throw new Error('No path to all shelters found');
}

export async function part1(lines: string[]) {
	const regions: Tile[][][] = [];
	let nextRegion: Tile[][] = [];
	regions.push(nextRegion);
	for (const line of lines) {
		if (line === '') {
			nextRegion = [];
			regions.push(nextRegion);
			continue;
		}
		nextRegion.push(line.split('') as Tile[]);
	}

	return regions.map(getRegionShortestPaths).reduce((prev, curr) => prev * curr, 1);
}

export async function part2(lines: string[]) {
	const regions: Tile[][][] = [];
	let nextRegion: Tile[][] = [];
	regions.push(nextRegion);
	for (const line of lines) {
		if (line === '') {
			nextRegion = [];
			regions.push(nextRegion);
			continue;
		}
		nextRegion.push(line.split('') as Tile[]);
	}

	return regions.map(getRegionShortestPathsBroadcast).reduce((prev, curr) => prev * curr, 1);
}
