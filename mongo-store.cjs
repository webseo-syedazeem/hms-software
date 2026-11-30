'use strict';
const { MongoClient } = require('mongodb');
let connection;

async function open() {
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, maxPoolSize: 8 });
  try {
    await client.connect();
    const db = client.db(process.env.MONGODB_DB || 'meridian_hms');
    const records = db.collection('records');
    const audit = db.collection('audit');
    await records.createIndex({ facility: 1, module: 1, id: 1 }, { unique: true });
    await records.createIndex({ facility: 1, titleKey: 1 }, { unique: true, partialFilterExpression: { module: 0 } });
    await audit.createIndex({ timestamp: -1, _id: -1 });
    return {
      all: () => records.find({}, { projection: { _id: 0, titleKey: 0, createdAt: 0 } }).sort({ createdAt: -1, _id: -1 }).toArray(),
      events: async () => (await audit.find({}, { projection: { _id: 0 } }).sort({ timestamp: -1, _id: -1 }).limit(100).toArray())
        .map(event => ({ ...event, timestamp: event.timestamp.toISOString().slice(0, 19).replace('T', ' ') })),
      save: async ({ facility, module, id, fields, version }) => {
        const session = client.startSession();
        try {
          return await session.withTransaction(async () => {
            const data = { ...fields, titleKey: fields.title.toLowerCase() };
            let saved;
            if (version !== null) {
              saved = await records.findOneAndUpdate({ facility, module, id, version }, { $set: data, $inc: { version: 1 } }, { session, returnDocument: 'after' });
              if (!saved) return { conflict: true };
            } else {
              saved = { facility, module, id, ...data, version: 1, createdAt: new Date() };
              await records.insertOne(saved, { session });
            }
            await audit.insertOne({ timestamp: new Date(), action: version === null ? 'Created' : 'Updated', facility, module, record_id: id }, { session });
            const { _id, titleKey, createdAt, facility: ignoredFacility, module: ignoredModule, ...result } = saved;
            return { record: result };
          });
        } catch (error) {
          if (error.code === 11000) return { duplicate: true };
          throw error;
        } finally {
          await session.endSession();
        }
      }
    };
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}

module.exports = function mongoStore() {
  connection ??= open().catch(error => { connection = undefined; throw error; });
  return connection;
};
