WITH numbered_servers AS (
  SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt", "id") AS row_number
  FROM "Server"
  WHERE "port" IS NULL
), available_ports AS (
  SELECT candidates.port, ROW_NUMBER() OVER (ORDER BY candidates.port) AS row_number
  FROM generate_series(25565, 65535) AS candidates(port)
  WHERE NOT EXISTS (
    SELECT 1 FROM "Server" AS assigned WHERE assigned."port" = candidates.port
  )
)
UPDATE "Server" AS server
SET "port" = available_ports.port
FROM numbered_servers
JOIN available_ports USING (row_number)
WHERE server."id" = numbered_servers."id";

CREATE UNIQUE INDEX "Server_port_key" ON "Server"("port");
