import type { StationDatabase } from "../server/station.js";

export function durableDatabase(
  storage: DurableObjectStorage,
): StationDatabase {
  return {
    exec(sql) {
      storage.sql.exec(sql).toArray();
    },
    prepare(sql) {
      return {
        get: (...params) => storage.sql.exec(sql, ...params).next().value,
        all: (...params) => storage.sql.exec(sql, ...params).toArray(),
        run: (...params) => {
          storage.sql.exec(sql, ...params).toArray();
        },
      };
    },
    transactionSync: (callback) => storage.transactionSync(callback),
    close() {},
  };
}
