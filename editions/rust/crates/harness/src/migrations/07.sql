-- 7: plugins (M9). Each kept version's manifest and file hashes; the files live under plugins/.
    CREATE TABLE plugins(
      id TEXT PRIMARY KEY, version TEXT NOT NULL, digest TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
      source TEXT NOT NULL CHECK(source IN ('catalog','folder')), note TEXT, installed_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE plugin_versions(
      plugin TEXT NOT NULL, version TEXT NOT NULL, digest TEXT NOT NULL, manifest TEXT NOT NULL, files TEXT NOT NULL,
      source TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY(plugin, version));
    CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
