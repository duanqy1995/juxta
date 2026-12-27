import { describe, expect, it } from 'vitest';
import { inferSpeechLang } from '@/lib/tts/speech';

describe('lightweight browser TTS helper', () => {
  it('infers BCP-47 speech language accurately from text script and target language', () => {
    expect(inferSpeechLang('今天我们来解读这篇多模态论文', 'zh-CN')).toBe('zh-CN');
    expect(inferSpeechLang('今天我們來解讀這篇多模態論文', 'zh-TW')).toBe('zh-TW');
    expect(inferSpeechLang('これは音声認識のテストです', 'zh-CN')).toBe('ja-JP');
    expect(inferSpeechLang('음성 인식 테스트입니다', 'zh-CN')).toBe('ko-KR');
    expect(inferSpeechLang('Modern models are natively multimodal.', 'zh-CN')).toBe('en-US');
    expect(inferSpeechLang('Bonjour tout le monde', 'fr')).toBe('fr-FR');
  });
});
