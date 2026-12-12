import { createWriteStream } from 'node:fs';
import { mkdir, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backupDirectory = path.join(projectRoot, 'backups');
const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const backupPath = path.join(backupDirectory, `pollwave-${timestamp}.dump`);

await mkdir(backupDirectory, { recursive: true, mode: 0o700 });
const backupFile = createWriteStream(backupPath, { flags: 'wx', mode: 0o600 });
let backupFileCreated = false;
backupFile.once('open', () => {
  backupFileCreated = true;
});
const docker = spawn('docker', [
  'compose',
  '--env-file', 'docker/.env',
  '-f', 'docker/docker-compose.yml',
  'exec',
  '-T',
  'postgres',
  'pg_dump',
  '-U', 'pollwave',
  '-d', 'pollwave',
  '--format=custom'
], { cwd: projectRoot, stdio: ['ignore', 'pipe', 'inherit'] });

docker.stdout.pipe(backupFile);

try {
  const childExit = new Promise((resolve, reject) => {
    docker.once('error', reject);
    docker.once('close', resolve);
  });
  const backupComplete = new Promise((resolve, reject) => {
    backupFile.once('finish', resolve);
    backupFile.once('error', reject);
  });
  const [exitCode] = await Promise.all([childExit, backupComplete]);
  if (exitCode !== 0) {
    throw new Error(`Database backup failed (docker exited with code ${exitCode}).`);
  }
  console.log(`Database backup written to ${path.relative(projectRoot, backupPath)}`);
} catch (error) {
  docker.kill();
  backupFile.destroy();
  if (backupFileCreated) {
    await unlink(backupPath).catch((cleanupError) => {
      if (cleanupError.code !== 'ENOENT') throw cleanupError;
    });
  }
  throw error;
}
