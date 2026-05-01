I want to make an embeddable free drawing/handwriting plugin for siyuan-note. This plugin is based on the canvas library perfect-freehand. The plugin must be in the root folder instead of dist etc.

# Features:

- Toolbar: Undo, redo
- Auto save state (perfect-freehand exports in some format, svg i guess) with syncing
- Render plugin with saved state when note is closed and reopened.

# Subfolders:

- `siyuan-plugin-api-reference`: folder which contains siyuan's plugin api which you can use as a reference
- `perfect-freehand`: the folder containing the source of the free drawing tool/canvas plugin to use. Use the readme and source to figure out how it works

