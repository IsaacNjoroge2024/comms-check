import { connect, createServer, type Socket } from 'node:net';

/** A network that can go silent, as Wi-Fi does: nothing is closed, but nothing arrives. */
export async function silentNetwork(port: number) {
  const open = new Set<{ dead: boolean; ends: Socket[] }>();
  let silent = false;
  const server = createServer((phone) => {
    const game = connect(port, 'localhost');
    const line = { dead: silent, ends: [phone, game] };
    open.add(line);
    for (const [from, to] of [
      [phone, game],
      [game, phone],
    ] as const) {
      from.on('data', (data) => line.dead || to.write(data));
      from.on('close', () => line.dead || to.destroy());
      from.on('error', () => {});
    }
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  return {
    url: `http://localhost:${typeof address === 'object' && address ? address.port : 0}`,
    drop() {
      silent = true;
      for (const line of open) line.dead = true;
    },
    /** Only new connections work again, as after a change of network. */
    restore() {
      silent = false;
    },
    close() {
      for (const { ends } of open) for (const end of ends) end.destroy();
      server.close();
    },
  };
}
