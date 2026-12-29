# Enable WAL mode and generous busy timeout for SQLite concurrency in test & dev.
Rails.application.config.after_initialize do
  ActiveSupport.on_load(:active_record) do
    next unless ActiveRecord::Base.connection_db_config.adapter == "sqlite3"

    conn = ActiveRecord::Base.connection
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA busy_timeout = 5000;")
  rescue StandardError
    # Ignore during early rake/db:create before database file exists
  end
end
