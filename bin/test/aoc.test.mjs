import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
	access,
	chmod,
	cp,
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	realpath,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const exists = (path) =>
	access(path).then(
		() => true,
		() => false,
	);

async function fixture(t) {
	const root = await realpath(await mkdtemp(join(tmpdir(), 'aoc runner ')));
	t.after(() => rm(root, { recursive: true, force: true }));
	const write = async (path, contents) => {
		await mkdir(dirname(join(root, path)), { recursive: true });
		await writeFile(join(root, path), contents);
	};
	await mkdir(join(root, 'bin/src'), { recursive: true });
	await cp(join(repository, 'bin/src/aoc.ts'), join(root, 'bin/src/aoc.ts'));
	await cp(join(repository, 'bin/templates'), join(root, 'bin/templates'), { recursive: true });
	await symlink(join(repository, 'node_modules'), join(root, 'node_modules'), 'junction');
	await write('package.json', JSON.stringify({ type: 'module', main: 'bin/src/aoc.ts' }));
	const run = (args = [], { cwd = root, env = {}, preload, directoryEntry = false } = {}) => {
		const childEnv = { ...process.env };
		delete childEnv.AOC_YEAR;
		const flags = ['--experimental-transform-types'];
		if (preload) flags.push('--import', pathToFileURL(join(root, preload)).href);
		const result = spawnSync(
			process.execPath,
			[...flags, directoryEntry ? root : join(root, 'bin/src/aoc.ts'), ...args],
			{
				cwd,
				env: { ...childEnv, ...env },
				encoding: 'utf8',
				timeout: 15_000,
			},
		);
		assert.ifError(result.error);
		return result;
	};
	const read = (path) => readFile(join(root, path), 'utf8');
	return { root, write, read, run };
}

function success(result) {
	assert.equal(result.status, 0, result.stdout + result.stderr);
	return result.stdout;
}

async function currentFiles(f) {
	await f.write('inputs/sample.txt', 'sample\n');
	await f.write('inputs/real.txt', 'real\n');
	await f.write('src/index.ts', 'export const original = true;\n');
}

async function archivedFiles(f) {
	await f.write('archive/2026/inputs/Day1Sample.txt', 'old sample');
	await f.write('archive/2026/inputs/Day1.txt', 'old real');
	await f.write('archive/2026/Day1.ts', 'old source');
}

async function renameFault(f, condition) {
	await f.write(
		'rename-fault.mjs',
		`
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
const original = fs.rename;
fs.rename = async (from, to) => {
  if (${condition}) throw new Error('Injected rename failure');
  return original(from, to);
};
syncBuiltinESMExports();
`,
	);
}

test('CLI starts from TypeScript without compiled runner output', async (t) => {
	const f = await fixture(t);
	assert.equal(await exists(join(f.root, 'bin/dist')), false);
	assert.match(success(f.run(['--help'])), /CLI to manage AOC/);
	assert.match(success(f.run(['--help'], { directoryEntry: true })), /CLI to manage AOC/);
});

test('init creates missing directories and protects existing files', async (t) => {
	const f = await fixture(t);
	success(f.run(['init']));
	assert.equal(await f.read('inputs/sample.txt'), '');
	assert.equal(await f.read('inputs/real.txt'), '');
	assert.equal(await f.read('src/index.ts'), await f.read('bin/templates/index.ts'));
	await f.write('src/index.ts', 'keep this');
	assert.equal(f.run(['init']).status, 1);
	assert.equal(await f.read('src/index.ts'), 'keep this');
});

test('init checks the template before overwriting inputs', async (t) => {
	const f = await fixture(t);
	await currentFiles(f);
	await rm(join(f.root, 'bin/templates/index.ts'));
	assert.equal(f.run(['init', '--force']).status, 1);
	assert.equal(await f.read('inputs/sample.txt'), 'sample\n');
	assert.equal(await f.read('inputs/real.txt'), 'real\n');
});

test('archive creates a new year and reads the repository .env from another cwd', async (t) => {
	const f = await fixture(t);
	await currentFiles(f);
	await f.write('.env', 'AOC_YEAR=2026\n');
	success(f.run(['archive', '1'], { cwd: tmpdir() }));
	assert.equal(await f.read('archive/2026/inputs/.gitkeep'), '');
	assert.equal(await f.read('archive/2026/inputs/Day1Sample.txt'), 'sample\n');
	assert.equal(await f.read('archive/2026/inputs/Day1.txt'), 'real\n');
	assert.equal(await f.read('archive/2026/Day1.ts'), 'export const original = true;\n');
	assert.equal(await exists(join(f.root, 'src/index.ts')), false);
	assert.deepEqual((await readdir(join(f.root, 'archive/2026'))).sort(), ['Day1.ts', 'inputs']);
});

test('missing archive source leaves all other source files in place', async (t) => {
	const f = await fixture(t);
	await currentFiles(f);
	await rm(join(f.root, 'inputs/real.txt'));
	assert.equal(f.run(['archive', '1', '-y', '2026']).status, 1);
	assert.equal(await f.read('inputs/sample.txt'), 'sample\n');
	assert.equal(await f.read('src/index.ts'), 'export const original = true;\n');
	assert.equal(await exists(join(f.root, 'archive/2026/Day1.ts')), false);
});

test('existing archive is protected without --force', async (t) => {
	const f = await fixture(t);
	await currentFiles(f);
	await archivedFiles(f);
	const result = f.run(['archive', '1', '-y', '2026']);
	assert.equal(result.status, 1);
	assert.match(result.stderr, /Archive already exists/);
	assert.equal(await f.read('archive/2026/Day1.ts'), 'old source');
	assert.equal(await f.read('src/index.ts'), 'export const original = true;\n');
});

test('--force replaces archived files and cleans up backups', async (t) => {
	const f = await fixture(t);
	await currentFiles(f);
	await archivedFiles(f);
	await f.write('archive/2026/inputs/.gitkeep', 'existing marker\n');
	success(f.run(['archive', '1', '-y', '2026', '--force']));
	assert.equal(await f.read('archive/2026/inputs/.gitkeep'), 'existing marker\n');
	assert.equal(await f.read('archive/2026/inputs/Day1Sample.txt'), 'sample\n');
	assert.equal(await f.read('archive/2026/inputs/Day1.txt'), 'real\n');
	assert.equal(await f.read('archive/2026/Day1.ts'), 'export const original = true;\n');
	assert.deepEqual((await readdir(join(f.root, 'archive/2026'))).sort(), ['Day1.ts', 'inputs']);
});

for (const force of [false, true]) {
	test(`archive rolls back failed moves${force ? ' and restores overwritten archives' : ''}`, async (t) => {
		const f = await fixture(t);
		await currentFiles(f);
		if (force) await archivedFiles(f);
		await renameFault(f, "String(from).endsWith('/src/index.ts')");
		const result = f.run(['archive', '1', '-y', '2026', ...(force ? ['--force'] : [])], {
			preload: 'rename-fault.mjs',
		});
		assert.equal(result.status, 1);
		assert.match(result.stderr, /changes were rolled back/);
		assert.equal(await f.read('inputs/sample.txt'), 'sample\n');
		assert.equal(await f.read('inputs/real.txt'), 'real\n');
		assert.equal(await f.read('src/index.ts'), 'export const original = true;\n');
		if (force) {
			assert.equal(await f.read('archive/2026/inputs/Day1Sample.txt'), 'old sample');
			assert.equal(await f.read('archive/2026/inputs/Day1.txt'), 'old real');
			assert.equal(await f.read('archive/2026/Day1.ts'), 'old source');
		} else {
			assert.equal(await exists(join(f.root, 'archive/2026/inputs/Day1Sample.txt')), false);
			assert.equal(await exists(join(f.root, 'archive/2026/inputs/Day1.txt')), false);
		}
		assert.equal(
			(await readdir(join(f.root, 'archive/2026'))).some((name) => name.startsWith('.archive-')),
			false,
		);
	});
}

test('failed rollback preserves both versions and reports the recovery directory', async (t) => {
	const f = await fixture(t);
	await currentFiles(f);
	await archivedFiles(f);
	await renameFault(f, "String(from).endsWith('/inputs/real.txt') || String(to).endsWith('/inputs/sample.txt')");
	const result = f.run(['archive', '1', '-y', '2026', '--force'], { preload: 'rename-fault.mjs' });
	assert.equal(result.status, 1);
	assert.match(result.stderr, /Archive rollback failed; recovery files are in/);
	const [backup] = (await readdir(join(f.root, 'archive/2026'))).filter((name) => name.startsWith('.archive-'));
	assert.ok(backup);
	assert.equal(await f.read(`archive/2026/${backup}/0`), 'old sample');
	assert.equal(await f.read('archive/2026/inputs/Day1Sample.txt'), 'sample\n');
	assert.equal(await f.read('archive/2026/inputs/Day1.txt'), 'old real');
	assert.equal(await f.read('inputs/real.txt'), 'real\n');
});

test('increment archives the current puzzle and initializes the next one', async (t) => {
	const f = await fixture(t);
	await currentFiles(f);
	success(f.run(['increment', '1', '-y', '2026']));
	assert.equal(await f.read('archive/2026/Day1.ts'), 'export const original = true;\n');
	assert.equal(await f.read('src/index.ts'), await f.read('bin/templates/index.ts'));
	assert.equal(await f.read('inputs/sample.txt'), '');
	assert.equal(await f.read('inputs/real.txt'), '');
});

test('increment checks the template before archiving the current puzzle', async (t) => {
	const f = await fixture(t);
	await currentFiles(f);
	await rm(join(f.root, 'bin/templates/index.ts'));
	assert.equal(f.run(['increment', '1', '-y', '2026']).status, 1);
	assert.equal(await f.read('src/index.ts'), 'export const original = true;\n');
	assert.equal(await f.read('inputs/real.txt'), 'real\n');
});

test('line input normalizes line endings, preserves spacing, and isolates parts', async (t) => {
	const f = await fixture(t);
	await f.write(
		'dist/index.js',
		'export function part1(lines) { lines.reverse(); lines.pop(); return lines; } export function part2(lines) { return JSON.stringify(lines); }',
	);
	for (const ending of ['\n', '\r\n', '\r']) {
		await f.write('inputs/sample.txt', ['  one  ', '', 'three', ''].join(ending));
		const output = success(f.run(['run', '--sample']));
		assert.match(output, /Part two result:\s*\["  one  ","","three"\]/);
		assert.match(success(f.run(['run', '--sample', '--part', '2'])), /Part two result:\s*\["  one  ","","three"\]/);
	}
	await f.write('inputs/sample.txt', 'a\n\n');
	assert.match(success(f.run(['run', '--sample', '--part', '2'])), /\["a",""\]/);
});

test('raw input preserves all whitespace and line endings', async (t) => {
	const f = await fixture(t);
	await f.write(
		'dist/index.js',
		'export const useRawInput = true; export function part1(input) { return JSON.stringify(input); }',
	);
	const input = '  a\r\n\r\n';
	await f.write('inputs/sample.txt', input);
	assert.ok(success(f.run(['run', '--sample'])).includes(JSON.stringify(input)));
});

test('runner supports saved single-part puzzles and diagnoses missing exports', async (t) => {
	const f = await fixture(t);
	await f.write('inputs/sample.txt', 'input');
	await f.write('dist/index.js', 'export function part2() { return 42; }');
	const output = success(f.run(['run', '--sample']));
	assert.match(output, /Part two result:\s*42/);
	assert.doesNotMatch(output, /Part one result/);
	assert.match(f.run(['run', '--sample', '--part', '1']).stderr, /Puzzle does not export part1/);
	await f.write('dist/index.js', 'export const value = 42;');
	assert.match(f.run(['run', '--sample']).stderr, /Puzzle must export a part1 or part2 function/);
});

async function buildFixture(t) {
	const f = await fixture(t);
	await f.write('inputs/sample.txt', 'input');
	await f.write('dist/index.js', 'export function part1() { return "puzzle executed"; }');
	await f.write(
		'fake-bin/yarn',
		`#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
writeFileSync(process.env.BUILD_LOG, JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }));
console.log('compiler stdout');
console.error('compiler diagnostic');
process.exit(Number(process.env.BUILD_EXIT ?? 0));
`,
	);
	await chmod(join(f.root, 'fake-bin/yarn'), 0o755);
	const env = { PATH: `${join(f.root, 'fake-bin')}:${process.env.PATH}`, BUILD_LOG: join(f.root, 'build-log.json') };
	return { ...f, env };
}

test('successful build may write stderr and always runs from the repository root', async (t) => {
	const f = await buildFixture(t);
	const result = f.run(['run', '--sample', '--build'], { cwd: tmpdir(), env: f.env });
	assert.match(success(result), /puzzle executed/);
	assert.match(result.stderr, /compiler diagnostic/);
	assert.deepEqual(JSON.parse(await f.read('build-log.json')), { cwd: f.root, args: ['build:output', '--pretty'] });
});

test('failed builds retain diagnostics and stop before running the puzzle', async (t) => {
	const f = await buildFixture(t);
	const result = f.run(['run', '--sample', '--build'], { env: { ...f.env, BUILD_EXIT: '2' } });
	assert.equal(result.status, 1);
	assert.match(result.stdout, /compiler stdout/);
	assert.match(result.stderr, /compiler diagnostic/);
	assert.match(result.stderr, /exit 2/);
	assert.doesNotMatch(result.stdout, /puzzle executed/);
});

test('native archive imports support enums, relative imports, and raw inputs', async (t) => {
	const f = await fixture(t);
	await f.write('archive/2026/helper.ts', 'export enum Prefix { Value = "native:" }');
	await f.write(
		'archive/2026/Day1.ts',
		'import { Prefix } from "./helper.ts"; export const useRawInput = true; export function part1(input: string) { return Prefix.Value + input; }',
	);
	await f.write('archive/2026/inputs/Day1Sample.txt', 'raw\ninput');
	const output = success(f.run(['run-archive', '1', '2026', '--sample', '--time']));
	assert.match(output, /native:raw\ninput/);
	assert.match(output, /Time Taken \(part 1\)/);
	assert.doesNotMatch(output, /Part two result/);
});

test('older archives run with selected inputs and without legacy input paths', async (t) => {
	const f = await fixture(t);
	for (const [year, day, input, expected] of [
		[2022, 1, '1000\n2000\n3000\n\n4000\n\n5000\n6000\n\n7000\n8000\n9000\n\n10000\n', /Part two result:\s*45000/],
		[2022, 2, 'A Y\nB X\nC Z\n', /Part two result:\s*12/],
		[
			2022,
			5,
			'    [D]    \n[N] [C]    \n[Z] [M] [P]\n 1   2   3 \n\nmove 1 from 2 to 1\nmove 3 from 1 to 3\nmove 2 from 2 to 1\nmove 1 from 1 to 2\n',
			/Part two result:\s*MCD/,
		],
		[2022, 20, '1\n2\n-3\n3\n-2\n0\n4\n', /Part two result:\s*1623178306/],
		[
			2022,
			22,
			'        ...#\n        .#..\n        #...\n        ....\n...#.......#\n........#...\n..#....#....\n..........#.\n        ...#....\n        .....#..\n        .#......\n        ......#.\n\n10R5L5R10L4R5L5\n',
			/Part two result:\s*5031/,
		],
		[2022, 25, '1\n1\n', /Part one result:\s*2/],
		[2023, 1, '1abc2\npqr3stu8vwx\na1b2c3d4e5f\ntreb7uchet\n', /Part one result:\s*142/],
		[2023, 2, 'Game 1: 1 red, 2 green, 3 blue\nGame 2: 99 red, 1 green, 1 blue\n', /Part one result:\s*1/],
		[2025, 1, 'L68\nL30\nR48\nL5\nR60\nL55\nL1\nL99\nR14\nL82\n', /Part one result:\s*3[\s\S]*Part two result:\s*6/],
		[
			2025,
			10,
			'[.##.] (3) (1,3) (2) (2,3) (0,2) (0,1) {3,5,4,7}\n[...#.] (0,2,3,4) (2,3) (0,4) (0,1,2) (1,2,3,4) {7,5,12,7,2}\n[.###.#] (0,1,2,3,4) (0,3,4) (0,1,2,4,5) (1,2) {10,11,11,5,10,5}\n',
			/Part one result:\s*7[\s\S]*Part two result:\s*33/,
		],
	]) {
		await f.write(
			`archive/${year}/Day${day}.ts`,
			await readFile(join(repository, `archive/${year}/Day${day}.ts`), 'utf8'),
		);
		await f.write(`archive/${year}/inputs/Day${day}Sample.txt`, input);
		assert.match(success(f.run(['run-archive', String(day), String(year), '--sample'])), expected);
	}
});

test('every archived puzzle imports natively without reading inputs or running solutions', async () => {
	const urls = [];
	for (const year of await readdir(join(repository, 'archive'))) {
		for (const file of await readdir(join(repository, 'archive', year))) {
			if (file.endsWith('.ts')) urls.push(pathToFileURL(join(repository, 'archive', year, file)).href);
		}
	}
	const code = `for (const url of ${JSON.stringify(urls)}) {
  const puzzle = await import(url);
  if (typeof puzzle.part1 !== 'function' && typeof puzzle.part2 !== 'function') throw new Error(url);
}`;
	const result = spawnSync(
		process.execPath,
		['--experimental-transform-types', '--input-type=module', '--eval', code],
		{
			cwd: tmpdir(),
			encoding: 'utf8',
			timeout: 15_000,
		},
	);
	assert.ifError(result.error);
	assert.equal(result.status, 0, result.stderr);
	assert.equal(result.stdout, '');
});
