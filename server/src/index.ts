import { Server } from '@hocuspocus/server';
import { PrismaClient } from '@prisma/client';
import * as Y from 'yjs';

const prisma = new PrismaClient();

const server = Server.configure({
  port: 1234,

  async onLoadDocument({ document, documentName }) {
    const doc = await prisma.document.findUnique({
      where: { roomName: documentName },
    });

    if (doc) {
      const update = new Uint8Array(doc.data);
      Y.applyUpdate(document, update);
    }

    return document;
  },

  async onStoreDocument({ document, documentName }) {
    const data = Buffer.from(Y.encodeStateAsUpdate(document));

    await prisma.document.upsert({
      where: { roomName: documentName },
      update: { data },
      create: { roomName: documentName, data },
    });
  },
});

server.listen().then(() => {
  console.log('Hocuspocus server listening on http://localhost:1234');
}).catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
