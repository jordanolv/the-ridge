const mode = process.argv[2];

process.once('message', () => {
  if (mode === 'hang') return setInterval(() => undefined, 1_000);
  if (mode === 'reject') return process.send!({ ok: false, error: 'Unsupported image type' }, () => process.exit(0));
  if (mode === 'exit') return process.exit(3);
  return process.kill(process.pid, mode === 'segv' ? 'SIGSEGV' : 'SIGKILL');
});
