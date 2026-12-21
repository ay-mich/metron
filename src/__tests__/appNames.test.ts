/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  displayAppName,
  parsePackageNameParam,
  resolveCachedAppIconUri,
} from '../domain/appNames';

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

describe('parsePackageNameParam', () => {
  it('accepts valid package name strings', () => {
    assert.equal(parsePackageNameParam('com.whatsapp'), 'com.whatsapp');
    assert.equal(parsePackageNameParam('org.demo.note-pad_1'), 'org.demo.note-pad_1');
    assert.equal(parsePackageNameParam('android'), 'android');
  });

  it('rejects empty, array, dot-segment, and unsafe route params', () => {
    assert.equal(parsePackageNameParam(undefined), null);
    assert.equal(parsePackageNameParam(''), null);
    assert.equal(parsePackageNameParam('   '), null);
    assert.equal(parsePackageNameParam(['com.whatsapp', 'com.youtube']), null);
    assert.equal(parsePackageNameParam('.'), null);
    assert.equal(parsePackageNameParam('..'), null);
    assert.equal(parsePackageNameParam('../secret'), null);
    assert.equal(parsePackageNameParam('com.app\0'), null);
    assert.equal(parsePackageNameParam('com.app/extra'), null);
    assert.equal(parsePackageNameParam('a'.repeat(256)), null);
  });
});

describe('resolveCachedAppIconUri', () => {
  const iconDir = 'file:///data/user/0/com.kindled.metron/cache/app_icons';

  it('accepts exact cache URIs and normalizes single-slash file URIs', () => {
    assert.equal(
      resolveCachedAppIconUri(
        'file:///data/user/0/com.kindled.metron/cache/app_icons/com.whatsapp.png',
        'com.whatsapp',
        iconDir
      ),
      'file:///data/user/0/com.kindled.metron/cache/app_icons/com.whatsapp.png'
    );
    assert.equal(
      resolveCachedAppIconUri(
        'file:/data/user/0/com.kindled.metron/cache/app_icons/com.whatsapp.png',
        'com.whatsapp',
        `${iconDir}/`
      ),
      'file:///data/user/0/com.kindled.metron/cache/app_icons/com.whatsapp.png'
    );
  });

  it('sanitizes package characters and rejects mismatched or arbitrary URIs', () => {
    assert.equal(
      resolveCachedAppIconUri(
        'file:///data/user/0/com.kindled.metron/cache/app_icons/com_app_name.png',
        'com/app:name',
        iconDir
      ),
      'file:///data/user/0/com.kindled.metron/cache/app_icons/com_app_name.png'
    );
    assert.equal(resolveCachedAppIconUri(null, 'com.whatsapp', iconDir), null);
    assert.equal(resolveCachedAppIconUri('https://example.com/icon.png', 'com.whatsapp', iconDir), null);
    assert.equal(
      resolveCachedAppIconUri(
        'file:///other-device/cache/app_icons/com.whatsapp.png',
        'com.whatsapp',
        iconDir
      ),
      null
    );
    assert.equal(
      resolveCachedAppIconUri(
        'file:///data/user/0/com.kindled.metron/cache/app_icons/other.app.png',
        'com.whatsapp',
        iconDir
      ),
      null
    );
    assert.equal(
      resolveCachedAppIconUri(
        'file:///data/user/0/com.kindled.metron/cache/app_icons/.png',
        '   ',
        iconDir
      ),
      null
    );
  });
});
