import { createProject, type Project } from './project';
import { b, sh, next } from '../blocks/define';

/** A small showcase project: join message, /heal command, timed broadcast, and a function. */
export function exampleProject(): Project {
  const p = createProject('Welcome Plugin');
  p.meta.author = 'You';
  p.meta.description = 'Greets players, heals them with /heal and keeps count.';
  const joins = { id: 'var_joins', name: 'join count' };
  const who = { id: 'var_who', name: 'who' };
  p.workspace = {
    variables: [joins, who],
    blocks: {
      languageVersion: 0,
      blocks: [
        b('vex_event_join', {}, {
          DO: next(
            b('math_change', { VAR: joins }, { DELTA: sh.num(1) }),
            b('vex_send_message', {}, {
              TEXT: b('text_join', {}, { ADD0: sh.text('&aWelcome, '), ADD1: b('vex_player_name', {}, { P: sh.player() }), ADD2: sh.text('! You are visitor #'), ADD3: b('variables_get', { VAR: joins }) }, { extraState: { itemCount: 4 } }),
              P: sh.player(),
            }),
            b('vex_player_play_sound', {}, { SOUND: sh.sound('ENTITY_PLAYER_LEVELUP'), P: sh.player(), VOL: sh.num(1), PITCH: sh.num(1) }),
            b('procedures_callnoreturn', {}, { ARG0: sh.player() }, { extraState: { name: 'give starter kit', params: ['who'] } }),
          ),
        }, { x: 40, y: 40 }),

        b('vex_event_command', { NAME: 'heal' }, {
          DO: b('controls_if', {}, {
            IF0: b('vex_sender_is_player'),
            DO0: next(
              b('vex_player_set_stat', { WHAT: 'setHealth' }, { P: sh.player(), N: sh.num(20) }),
              b('vex_reply', {}, { TEXT: sh.text('&dYou feel refreshed.') }),
            ),
            ELSE: b('vex_reply', {}, { TEXT: sh.text('Only players can be healed.') }),
          }, { extraState: { hasElse: true } }),
        }, { x: 40, y: 560 }),

        b('vex_event_every', { UNIT: 'SECONDS' }, {
          N: sh.num(600),
          DO: b('vex_broadcast', {}, { TEXT: sh.text('&7Tip: type /heal when you are hurt.') }),
        }, { x: 40, y: 940 }),

        b('procedures_defnoreturn', { NAME: 'give starter kit' }, {
          STACK: next(
            b('vex_give_item', {}, { ITEM: sh.item('BREAD', 8), P: b('variables_get', { VAR: who }) }),
            b('vex_give_item', {}, { ITEM: b('vex_item_named', {}, { ITEM: sh.item('WOODEN_SWORD', 1), NAME: sh.text('&bTraining Sword'), LORE: sh.text('&7It has seen better days') }), P: b('variables_get', { VAR: who }) }),
          ),
        }, { extraState: { params: [who] }, x: 760, y: 40 }),
      ],
    },
  };
  return p;
}
