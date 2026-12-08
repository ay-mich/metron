/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { displayAppName } from '../domain/appNames';

describe('displayAppName', () => {
  it('uses known package display names regardless of raw label', () => {
    assert.equal(displayAppName('com.twitter.android', 'com.twitter.android'), 'X');
    assert.equal(displayAppName('com.openai.chatgpt', 'com.openai.chatgpt'), 'ChatGPT');
    assert.equal(displayAppName('WhatsApp Messenger', 'com.whatsapp'), 'WhatsApp');
  });

  it('keeps already-human labels untouched', () => {
    assert.equal(displayAppName('Signal', 'org.thoughtcrime.securesms'), 'Signal');
  });

  it('humanizes package-style app names', () => {
    assert.equal(displayAppName('com.example.my_reader', 'com.example.my_reader'), 'My Reader');
    assert.equal(displayAppName('org.demo.note-pad', 'org.demo.note-pad'), 'Note Pad');
  });
});
