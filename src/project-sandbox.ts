// 4.6.0 Phase 3.2: Per-Project Disposable Container Sandbox Auto-Detection.
// Inspects a workspace for Dockerfile, .devcontainer/devcontainer.json, or docker-compose.yml
// and builds a safe, rootless/read-only container run specification without executing a host shell.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkImage } from './container.ts';

export interface ProjectSandboxSpec {
  detected: boolean;
  source: 'devcontainer' | 'dockerfile' | 'compose' | 'default';
  image: string;
  file: string | null;
  readOnlyRoot: boolean;
  networkDisabled: boolean;
}

const DEFAULT_SANDBOX_IMAGE = 'node:22-alpine';

export function detectProjectSandbox(workspaceDir: string): ProjectSandboxSpec {
  const devcontainer = join(workspaceDir, '.devcontainer', 'devcontainer.json');
  if (existsSync(devcontainer)) {
    try {
      const parsed = JSON.parse(readFileSync(devcontainer, 'utf8')) as { image?: unknown };
      const img = typeof parsed.image === 'string' ? parsed.image.trim() : '';
      if (img) {
        checkImage(img);
        return {
          detected: true,
          source: 'devcontainer',
          image: img,
          file: '.devcontainer/devcontainer.json',
          readOnlyRoot: true,
          networkDisabled: true,
        };
      }
    } catch {
      // Fall through to Dockerfile / default.
    }
  }
  const dockerfile = join(workspaceDir, 'Dockerfile');
  if (existsSync(dockerfile)) {
    try {
      const text = readFileSync(dockerfile, 'utf8');
      const m = /^\s*FROM\s+([^\s]+)(?:\s|$)/im.exec(text);
      const img = m ? m[1]!.trim() : '';
      if (img && !img.includes('$')) {
        checkImage(img);
        return {
          detected: true,
          source: 'dockerfile',
          image: img,
          file: 'Dockerfile',
          readOnlyRoot: true,
          networkDisabled: true,
        };
      }
    } catch {
      // Fall through to default.
    }
  }
  const compose = join(workspaceDir, 'docker-compose.yml');
  if (existsSync(compose)) {
    return {
      detected: true,
      source: 'compose',
      image: DEFAULT_SANDBOX_IMAGE,
      file: 'docker-compose.yml',
      readOnlyRoot: true,
      networkDisabled: true,
    };
  }
  return {
    detected: false,
    source: 'default',
    image: DEFAULT_SANDBOX_IMAGE,
    file: null,
    readOnlyRoot: true,
    networkDisabled: true,
  };
}

/** Builds a safe, shell-free argv array for running a command inside a disposable container. */
export function buildDisposableSandboxArgv(
  engine: 'podman' | 'docker',
  workspaceDir: string,
  spec: ProjectSandboxSpec,
  command: string,
): string[] {
  checkImage(spec.image);
  const args = [
    engine,
    'run',
    '--rm',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--pids-limit=256',
    '--memory=1g',
  ];
  if (spec.readOnlyRoot) args.push('--read-only', '--tmpfs', '/tmp:rw,noexec,nosuid,size=128m');
  if (spec.networkDisabled) args.push('--network=none');
  args.push('-v', `${workspaceDir}:/workspace:rw`, '-w', '/workspace', spec.image, '/bin/sh', '-c', command);
  return args;
}
