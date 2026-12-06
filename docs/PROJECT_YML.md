# project.yml — the Vex Studio project file

A Vex Studio project is one YAML document. *Save as…* downloads it, *Open…* (or dropping the file
anywhere on the editor) loads it. A round trip (export → import) reproduces the project exactly.
The same document can also be written as JSON (`.vex.json`); the importer accepts both.

```yaml
# Vex Studio project file (project.yml, format 1)
vex:
  format: 1                     # schema version (required). Older files are migrated on import.
  generator: Vex Studio 0.1.0   # informational

project:
  id: 6b1c…                     # stable project id; the loader refuses bundles from a different project
  createdAt: 2026-12-06T10:00:00.000Z
  updatedAt: 2026-12-06T10:05:00.000Z

plugin:                         # → plugin.yml
  name: Welcome Plugin          # display name; sanitized to WelcomePlugin for plugin.yml
  version: 1.0.0
  author: You
  description: Greets players
  apiVersion: "1.21"
  commands:                     # extra commands (block-defined "when command runs" hats are merged in)
    - name: shop
      description: Open the shop
      usage: /shop
      permission: shop.use
      aliases: [s]
  permissions:
    - name: shop.use
      description: Use the shop
      default: "true"           # op | "true" | "false" | not op

settings:
  sourceComments: true          # emit "// label [block id]" lines in the generated script
  minecraftVersion: 1.21.4      # picker data + resource-pack pack_format

variables:                      # Blockly workspace variables
  - id: var_joins
    name: join count

workspace:                      # Blockly serialization (blocks, procedures, comments) — do not hand-edit
  blocks:
    languageVersion: 0
    blocks: [ … ]

menus:                          # GUI designer documents (see src/model/gui.ts)
  - id: menu_x
    name: Main
    type: chest                 # chest | hopper | dispenser | dropper | anvil
    rows: 3                     # chest only, 1–6
    title: "&8Main"
    elements:                   # layers, bottom to top
      - kind: slot              # slot | shape | image | group
        id: e1
        name: Diamond
        locked: false
        hidden: false
        slot: 13
        item: { material: DIAMOND, amount: 1, name: "&bShiny", lore: ["&7Click me"], glow: true }
        behavior:
          locked: true
          left: { type: event } # none | event | command | close | open | page | toggle
          right: { type: close }
          shiftLeft: { type: command, command: "say hi", asConsole: true }
          shiftRight: { type: open, menu: Shop }

assets:                         # imported images (base64 data URLs) referenced by image elements
  - id: a1
    name: logo.png
    mime: image/png
    dataUrl: data:image/png;base64,…
    width: 64
    height: 64

deploy:
  mode: url                     # url | file | inline
  allowedHosts: [github.com, objects.githubusercontent.com]
  packUrl: ""                   # external resource-pack URL, if self-hosted
  signingPublicKey: null        # Ed25519 public key (base64); the private key never leaves the browser
  version: 3                    # last generated bundle version
  history: [ … ]                # generated commands + file hashes (used for delta bundles)
```

## Validation

The importer validates the document before loading it and reports every problem with its
path and line number, for example:

```
project.yml has 2 problems
line 12: menus[0].rows must be at most 6
line 15: menus[1].type must be one of chest, hopper, dispenser, dropper, anvil (got "barrel")
```

Unknown top-level keys are errors (typos are caught); unknown keys inside `workspace`, items
and elements are allowed so newer files still open in older editors.

## Migration

* `vex.format: 0` (pre-release) files used `metadata:` and `blocks:`; they are rewritten to
  `plugin:` and `workspace:` on import.
* A raw `.vex.json` project pasted into a `.yml` file is detected and wrapped.
* Missing optional sections get defaults (`normalizeProject`).

## Importing an existing plugin.yml

*Import plugin.yml…* reads a Bukkit `plugin.yml` and prefills `plugin.name`, `version`,
`description`, `api-version`, `author`/`authors`, `commands` and `permissions`. The `main`
class is ignored (Vex plugins always use the Vex loader) and permission `children` are
dropped with a warning.
