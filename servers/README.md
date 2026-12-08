# Server data

Each Minecraft server stores its editable files in its own folder here:

```text
servers/<server-name>-<server-id-prefix>/
```

The folder is mounted into the Minecraft container as `/data`. It contains the
worlds, `server.properties`, EULA file, and server JAR. `mods/`, `plugins/`, and
`backups/` are sibling directories in the same folder. The panel shows and lets
you copy the folder's relative path.

These are live server files. Stop the server before editing world data or
configuration files, then start it again from the panel.
