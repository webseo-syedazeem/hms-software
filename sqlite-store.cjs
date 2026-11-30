'use strict';
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

module.exports = function sqliteStore() {
const db = new DatabaseSync(process.env.MERIDIAN_DB || path.join(__dirname, 'meridian.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS records (
    facility INTEGER NOT NULL, module INTEGER NOT NULL, id TEXT NOT NULL,
    title TEXT NOT NULL, workflow TEXT NOT NULL, detail TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Open','In progress','Completed')),
    version INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY(facility,module,id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS unique_patient_name
    ON records(facility,lower(title)) WHERE module=0;
  CREATE TABLE IF NOT EXISTS audit (
    seq INTEGER PRIMARY KEY, timestamp TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    action TEXT NOT NULL, facility INTEGER NOT NULL, module INTEGER NOT NULL, record_id TEXT NOT NULL
  );
`);

  return {
    all: () => db.prepare('SELECT * FROM records ORDER BY rowid DESC').all(),
    events: () => db.prepare('SELECT timestamp,action,facility,module,record_id FROM audit ORDER BY seq DESC LIMIT 100').all(),
    save({ facility, module, id, version, fields }) {
      const args = [fields.title, fields.workflow, fields.detail, fields.status];
      db.exec('BEGIN IMMEDIATE');
      try {
        if (version !== null) {
          const update = db.prepare('UPDATE records SET title=?,workflow=?,detail=?,status=?,version=version+1 WHERE facility=? AND module=? AND id=? AND version=?');
          if (!update.run(...args, facility,module,id,version).changes) {
            db.exec('ROLLBACK');
            return { conflict: true };
          }
        } else {
          db.prepare('INSERT INTO records(title,workflow,detail,status,facility,module,id) VALUES(?,?,?,?,?,?,?)').run(...args,facility,module,id);
        }
        db.prepare('INSERT INTO audit(action,facility,module,record_id) VALUES(?,?,?,?)').run(version === null ? 'Created' : 'Updated',facility,module,id);
        const record = db.prepare('SELECT id,title,workflow,detail,status,version FROM records WHERE facility=? AND module=? AND id=?').get(facility,module,id);
        db.exec('COMMIT');
        return { record };
      } catch (error) {
        db.exec('ROLLBACK');
        if (error.errcode === 2067) return { duplicate: true };
        throw error;
      }
    }
  };
};
