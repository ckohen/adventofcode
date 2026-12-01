#!/usr/bin/env node

import { Command, Argument, Option } from '@commander-js/extra-typings';
import { spawn } from 'node:child_process';
import process from 'node:process';
import * as dotenv from 'dotenv';
import { readFile, rename, access, writeFile, cp, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { URL, fileURLToPath } from 'node:url';

const repositoryRoot = new URL('../../', import.meta.url);
dotenv.config({ path: fileURLToPath(new URL('.env', repositoryRoot)), quiet: true });

// #region types
interface AOCFileRawInput {
	part1?: (input: string) => Promise<unknown> | unknown;
	part2?: (input: string) => Promise<unknown> | unknown;
	useRawInput: true;
}
interface AOCFileLineInput {
	part1?: (lines: string[]) => Promise<unknown> | unknown;
	part2?: (lines: string[]) => Promise<unknown> | unknown;
	useRawInput?: false;
}

type AOCFile = AOCFileLineInput | AOCFileRawInput;

// #endregion

// #region File constants

const distEntry = '../../dist/index.js';
const archiveRelativePath = (year: string | number) => `../../archive/${year}`;

const archiveSampleInputPath = (day: string | number, year: string | number) =>
	new URL(`${archiveRelativePath(year)}/inputs/Day${day}Sample.txt`, import.meta.url);
const archiveRealInputPath = (day: string | number, year: string | number) =>
	new URL(`${archiveRelativePath(year)}/inputs/Day${day}.txt`, import.meta.url);
const archiveIndexPath = (day: string | number, year: string | number) =>
	new URL(`${archiveRelativePath(year)}/Day${day}.ts`, import.meta.url);

const sampleInputPath = new URL(`../../inputs/sample.txt`, import.meta.url);
const realInputPath = new URL(`../../inputs/real.txt`, import.meta.url);
const srcIndexPath = new URL('../../src/index.ts', import.meta.url);
const templatePath = new URL('../templates/', import.meta.url);
const srcPath = new URL('../../src/', import.meta.url);

// #endregion

/**
 * Moves current inputs and code to the archive
 * @param day - The day to mark the archive as
 * @param year - The year to archive within
 * @param force - Whether to skip checking if the files exist
 */
async function archiveCurrent(day: string | number, year: string | number, force: boolean) {
	const files = [
		{ from: sampleInputPath, to: archiveSampleInputPath(day, year) },
		{ from: realInputPath, to: archiveRealInputPath(day, year) },
		{ from: srcIndexPath, to: archiveIndexPath(day, year) },
	];
	const destinations = await Promise.all(
		files.map(async ({ from, to }) => {
			if (!(await stat(from)).isFile()) throw new Error(`Not a file: ${fileURLToPath(from)}`);
			try {
				const destination = await stat(to);
				if (!force) throw new Error('Archive already exists (did you mean to use -f?)');
				if (!destination.isFile()) throw new Error(`Not a file: ${fileURLToPath(to)}`);
				return true;
			} catch (error) {
				if (typeof error === 'object' && error && 'code' in error && error.code === 'ENOENT') return false;
				throw error;
			}
		}),
	);
	const archivePath = new URL(`${archiveRelativePath(year)}/`, import.meta.url);
	await mkdir(new URL('inputs/', archivePath), { recursive: true });
	await writeFile(new URL('inputs/.gitkeep', archivePath), '', { flag: 'a' });
	const backupPath = await mkdtemp(fileURLToPath(new URL('.archive-', archivePath)));
	const moved: (typeof files)[number][] = [];
	const backups: { from: string; to: URL }[] = [];
	try {
		for (const [index, file] of files.entries()) {
			if (destinations[index]) {
				const backup = `${backupPath}/${index}`;
				await rename(file.to, backup);
				backups.push({ from: backup, to: file.to });
			}
			await rename(file.from, file.to);
			moved.push(file);
		}
	} catch (error) {
		const rollbackErrors: unknown[] = [];
		const unrestored = new Set<string>();
		for (const { from, to } of moved.toReversed()) {
			try {
				await rename(to, from);
			} catch (rollbackError) {
				unrestored.add(to.href);
				rollbackErrors.push(rollbackError);
			}
		}
		for (const { from, to } of backups.toReversed()) {
			// Preserve both versions if a failed rollback left new content at the destination.
			if (unrestored.has(to.href)) continue;
			try {
				await rename(from, to);
			} catch (rollbackError) {
				rollbackErrors.push(rollbackError);
			}
		}
		if (rollbackErrors.length) {
			throw new AggregateError(
				[error, ...rollbackErrors],
				`Archive rollback failed; recovery files are in ${backupPath}`,
			);
		}
		await rm(backupPath, { recursive: true });
		throw new Error('Could not archive files; changes were rolled back.', { cause: error });
	}
	await rm(backupPath, { recursive: true });
}

async function init(force: boolean) {
	if (!force) {
		const [sample, real, index] = await Promise.all([
			access(sampleInputPath).then(
				() => true,
				() => false,
			),
			access(realInputPath).then(
				() => true,
				() => false,
			),
			access(srcIndexPath).then(
				() => true,
				() => false,
			),
		]);
		if (sample || real || index) {
			console.error(`Could not create files, some or all files already exist (did you mean to use -f?)`);
			process.exit(1);
		}
	}
	try {
		await access(new URL('index.ts', templatePath));
		await Promise.all([
			mkdir(new URL('inputs/', repositoryRoot), { recursive: true }),
			mkdir(srcPath, { recursive: true }),
		]);
		await Promise.all([
			writeFile(sampleInputPath, '', { flag: force ? 'w' : 'wx' }),
			writeFile(realInputPath, '', { flag: force ? 'w' : 'wx' }),
			cp(templatePath, srcPath, { recursive: true, force }),
		]);
	} catch (err) {
		console.error(`Error creating files`, err);
		process.exit(1);
	}
}

/**
 * Runs the specified modules parts with the given input, outputting the result to the console
 * @param toRun - The file to run, imported as module
 * @param input - the raw input to use
 * @param part - The specific part to run (runs both when not specified)
 * @param time - Whether to time how long it takes to obtain results
 */
async function runCode(toRun: AOCFile, input: string, part?: '1' | '2', time?: boolean) {
	if (typeof toRun.part1 !== 'function' && typeof toRun.part2 !== 'function') {
		throw new Error('Puzzle must export a part1 or part2 function.');
	}
	// Remove one file-ending newline, preserving intentional blank lines and spacing.
	const lines = input.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
	const parts = part ? [part] : (['1', '2'] as const);
	for (const number of parts) {
		const key = number === '1' ? 'part1' : 'part2';
		if (typeof toRun[key] !== 'function') {
			if (part) throw new Error(`Puzzle does not export ${key}.`);
			continue;
		}
		const label = `Time Taken (part ${number})`;
		if (time) console.time(label);
		const result = toRun.useRawInput ? await toRun[key]!(input) : await toRun[key]!([...lines]);
		if (time) console.timeEnd(label);
		console.log(`Part ${number === '1' ? 'one' : 'two'} result:\n`, result);
	}
}

// #region Command defintion
const command = new Command();
command
	.name(`ckohen's AOC Runner`)
	.description('CLI to manage AOC code running and file management')
	.version('0.1.0')
	.showHelpAfterError('(add --help for additional information)');

const dayArg = new Argument('<day>', 'the current day of AOC');
const yearOption = new Option('-y, --year <year>', 'the current year of AOC').env('AOC_YEAR');
const forceOption = new Option('-f, --force', 'Ignores any file warnings and forcibily performs the copies');

command
	.command('archive')
	.description('Moves current src and inputs to the archive')
	.addArgument(dayArg)
	.addOption(forceOption)
	.addOption(yearOption)
	.action(async (day, options) => {
		const year = options.year;
		if (!year) {
			console.error('Year must be specified as an option or in ENV');
			process.exit(1);
		}
		await archiveCurrent(day, year, options.force ?? false);
	});

command
	.command('init')
	.description('Copies the template files to src and creates empty input files')
	.addOption(forceOption)
	.action(async (options) => await init(options.force ?? false));

command
	.command('increment')
	.description('Archives the current code and inits the next day')
	.addArgument(dayArg)
	.addOption(forceOption)
	.addOption(yearOption)
	.action(async (day, options) => {
		const year = options.year;
		if (!year) {
			console.error('Year must be specified as an option or in ENV');
			process.exit(1);
		}
		await access(new URL('index.ts', templatePath));
		await archiveCurrent(day, year, options.force ?? false);
		await init(options.force ?? false);
	});

const partOption = new Option('-p, --part <part>', 'the part to run (runs both if not specified)').choices([
	'1',
	'2',
] as const);
const sampleOption = new Option('-s, --sample', 'runs with sample data');
const buildOption = new Option('-b, --build', 'rebuilds the dist output before running');
const timeOption = new Option('-t, --time', 'times how long it takes to run each part');

command
	.command('run', { isDefault: true })
	.description('Runs the current days code')
	.addOption(partOption)
	.addOption(sampleOption)
	.addOption(buildOption)
	.addOption(timeOption)
	.action(async (options) => {
		if (options.build) {
			console.log('Building...');
			try {
				await new Promise<void>((resolve, reject) => {
					const build = spawn('yarn', ['build:output', '--pretty'], {
						cwd: repositoryRoot,
						stdio: 'inherit',
						shell: process.platform === 'win32',
					});
					build.once('error', reject);
					build.once('close', (code, signal) => {
						if (code === 0) resolve();
						else reject(new Error(`TypeScript build failed (${signal ? `signal ${signal}` : `exit ${code}`}).`));
					});
				});
			} catch (error) {
				console.error('Error executing build:\n', error);
				process.exit(1);
			}
		}

		let toRun: AOCFile;
		let input: string;
		try {
			toRun = await import(distEntry);
		} catch (err) {
			console.error('Could not find emitted javascript (did you forget to add -b?):\n', err);
			process.exit(1);
		}
		try {
			input = (await readFile(options.sample ? sampleInputPath : realInputPath)).toString();
		} catch (err) {
			console.error('Could not read input file:\n', err);
			process.exit(1);
		}

		if (input === '') {
			console.error('Input appears empty, did you forget to copy data in?');
			process.exit(1);
		}
		await runCode(toRun, input, options.part, options.time);
	});

command
	.command('run-archive')
	.argument('<day>', 'the day of AOC to run')
	.argument('<year>', 'the year of AOC to run')
	.addOption(partOption)
	.addOption(sampleOption)
	.addOption(timeOption)
	.action(async (day, year, options) => {
		console.log('Reading archive...');
		let toRun: AOCFile;
		let input: string;
		try {
			toRun = await import(archiveIndexPath(day, year).href);
		} catch (err) {
			console.error('Could not load archived TypeScript:\n', err);
			process.exit(1);
		}
		try {
			input = (
				await readFile(options.sample ? archiveSampleInputPath(day, year) : archiveRealInputPath(day, year))
			).toString();
		} catch (err) {
			console.error('Could not read input file:\n', err);
			process.exit(1);
		}

		if (input === '') {
			console.error('Input appears empty, did you forget to copy data in?');
			process.exit(1);
		}
		await runCode(toRun, input, options.part, options.time);
	});

try {
	await command.parseAsync();
} catch (error) {
	console.error(error);
	process.exitCode = 1;
}

// #endregion
