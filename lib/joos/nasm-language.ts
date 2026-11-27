import { StreamLanguage } from '@codemirror/language';

/** Minimal NASM highlighting for the read-only generated assembly. */

const DIRECTIVES = /^(section|segment|global|extern|align|db|dw|dd|resb|resw|resd|bits)\b/i;
const SIZES = /^(byte|word|dword)\b/i;
const REGISTERS = /^(e?[abcd]x|[abcd][lh]|e?[sd]i|e?[sb]p)\b/i;

interface State {
  sawInstruction: boolean;
}

export const nasm = StreamLanguage.define<State>({
  name: 'nasm',
  startState: () => ({ sawInstruction: false }),
  token(stream, state) {
    if (stream.sol()) state.sawInstruction = false;
    if (stream.eatSpace()) return null;
    if (stream.peek() === ';') {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(/^(['"`])(?:(?!\1).)*\1/)) return 'string';
    if (stream.match(/^-?(0x[0-9a-f]+|[0-9][0-9a-f]*h|\d+)\b/i)) return 'number';
    if (stream.match(DIRECTIVES)) {
      state.sawInstruction = true;
      return 'keyword';
    }
    if (stream.match(SIZES)) return 'typeName';
    if (stream.match(REGISTERS)) return 'atom';
    if (stream.match(/^[A-Za-z_.?$][\w.?$@#~]*:/)) return 'labelName';
    if (stream.match(/^[A-Za-z_.?$][\w.?$@#~]*/)) {
      if (!state.sawInstruction) {
        state.sawInstruction = true;
        return 'keyword';
      }
      return 'variableName';
    }
    stream.next();
    return null;
  },
});
