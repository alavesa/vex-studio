import type { Project } from '../model/project';
import type { BundleManifest } from '../model/bundle';
import { pluginSafeName } from '../model/project';

/** README.md bundled inside the exported jar. */
export function installReadme(project: Project, manifest: BundleManifest, hasPack: boolean): string {
  const name = pluginSafeName(project.meta.name);
  const commands = manifest.plugin.commands.filter((c) => c !== 'vex');
  return `# ${name} ${project.meta.version}

Built with Vex Studio (project version ${manifest.version}, ${manifest.createdAt}).
${project.meta.description ? `\n${project.meta.description}\n` : ''}
## Install

1. Stop the server (or use a plugin manager).
2. Drop \`${name}-${project.meta.version}.jar\` into the server's \`plugins/\` folder.
3. Start the server. Paper/Spigot ${manifest.apiVersion}+ with Java 21+ is required.
4. Run \`/vex status\` (needs the \`vex.admin\` permission, default: operators) to confirm the version.
${hasPack ? `
## Resource pack

This plugin ships a resource pack (\`pack/pack.zip\`). By default the loader hosts it with its built-in
HTTP server (see \`plugins/${name}/config.yml\`: \`pack.host\`, \`pack.port\`, \`pack.public-url\`).
If the server is behind a firewall or the host does not allow extra ports, upload \`pack.zip\` somewhere
public and set \`pack.url\` instead. Players receive it on join; use \`/vex pack all\` to resend.
` : ''}
## Update later without restarting

In Vex Studio open **Deploy → Generate Command** and run the command it produces, for example:

    /vex apply https://example.com/${name}-v2.vex.zip sha256:<hash>

Other commands: \`/vex status\`, \`/vex diff <source>\`, \`/vex rollback [n]\`, \`/vex reload\`, \`/vex pack [player|all]\`,
\`/vex confirm\` (when \`require-confirm: true\`).

Security settings live in \`plugins/${name}/config.yml\`: \`allowed-hosts\`, \`require-hash\`, \`signing-public-key\`,
\`require-confirm\`, \`allow-command-blocks\`. See docs/DEPLOY.md in the Vex Studio repository.

## Contents

${commands.length ? `Commands: ${commands.map((c) => '/' + c).join(', ')}\n` : ''}Files: ${Object.keys(manifest.files).join(', ') || '(none)'}
`;
}
