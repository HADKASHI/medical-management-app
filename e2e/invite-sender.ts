import { spawn } from 'node:child_process';
import { createECDH, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';

/** An email as the real Resend HTTP API would receive it. */
export interface SentEmail {
  from: string;
  to: string[];
  subject: string;
  text: string;
  attachments: Array<{ filename: string; content: string; content_type: string }>;
}

export interface InviteSender {
  /** Runs send-outbox until nothing is due, as the per-minute job would. */
  drain(): Promise<void>;
  /** Every email the fake Resend has accepted, oldest first. */
  emails: SentEmail[];
}

const FUNCTIONS = fileURLToPath(new URL('../supabase/functions/', import.meta.url));

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/**
 * Runs `fn` with the real send-outbox Edge Function, under Deno, against the
 * local database and a fake Resend server (RESEND_BASE_URL). No email leaves
 * this machine. Every key is made up here; `deno` must be on the PATH.
 */
export async function withInviteSender<T>(fn: (sender: InviteSender) => Promise<T>): Promise<T> {
  const emails: SentEmail[] = [];
  const apiKey = randomUUID();
  const resend = createServer((request, response) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => (body += chunk));
    request.on('end', () => {
      const accepted =
        request.method === 'POST' &&
        request.url === '/emails' &&
        request.headers.authorization === `Bearer ${apiKey}`;
      if (accepted) emails.push(JSON.parse(body) as SentEmail);
      response.writeHead(accepted ? 200 : 400, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ id: randomUUID() }));
    });
  });
  await new Promise<void>((resolve) => resend.listen(0, '127.0.0.1', resolve));

  const token = randomUUID();
  const vapid = createECDH('prime256v1');
  vapid.generateKeys();
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const deno = spawn(
    'deno',
    ['run', '--no-lock', '--allow-net', '--allow-env', '--config', 'deno.json', 'index.ts'],
    {
      cwd: `${FUNCTIONS}send-outbox`,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`,
        SEND_OUTBOX_TOKEN: token,
        VAPID_PUBLIC_KEY: vapid.getPublicKey('base64url'),
        VAPID_PRIVATE_KEY: vapid.getPrivateKey('base64url').padStart(43, 'A'),
        VAPID_SUBJECT: 'mailto:user@example.com',
        RESEND_API_KEY: apiKey,
        RESEND_BASE_URL: `http://127.0.0.1:${(resend.address() as AddressInfo).port}`,
      },
    },
  );
  let output = '';
  let stopped: string | null = null;
  deno.stdout.on('data', (chunk) => (output += chunk));
  deno.stderr.on('data', (chunk) => (output += chunk));
  deno.on('error', (error) => (stopped = `could not start deno: ${error.message}`));
  deno.on('exit', (code) => (stopped ??= `send-outbox exited with ${code}`));

  try {
    // The first start downloads the function's dependencies.
    const deadline = Date.now() + 60_000;
    while (!(await fetch(url).catch(() => null))) {
      if (stopped || Date.now() > deadline) {
        throw new Error(`${stopped ?? 'send-outbox did not start'}\n${output}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return await fn({
      emails,
      async drain() {
        // Each call claims up to 20 due rows; one that fails is due again only
        // a minute later, so this ends.
        for (;;) {
          const response = await fetch(url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!response.ok) throw new Error(`send-outbox: ${response.status}\n${output}`);
          const { sent, failed } = (await response.json()) as { sent: number; failed: number };
          if (sent + failed === 0) return;
        }
      },
    });
  } finally {
    deno.kill();
    await new Promise((resolve) => resend.close(resolve));
  }
}
