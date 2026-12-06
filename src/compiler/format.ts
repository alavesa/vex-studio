import * as prettier from 'prettier/standalone';
import * as babel from 'prettier/plugins/babel';
import * as estree from 'prettier/plugins/estree';

/** Format JavaScript with Prettier's browser build. Throws on syntax errors. */
export async function formatJs(code: string): Promise<string> {
  return prettier.format(code, {
    parser: 'babel',
    plugins: [babel, estree],
    semi: true,
    singleQuote: false,
    printWidth: 90,
    trailingComma: 'all',
  });
}
