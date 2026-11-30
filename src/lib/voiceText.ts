// 음성 받아쓰기 결과를 대화 칸에 붙이는 규칙(순수 함수)
/** 말한 내용을 '이름: 내용' 한 줄로 기존 글 뒤에 붙인다. 빈 말은 무시 */
export function appendSpoken(raw: string, spoken: string, speaker: string): string {
  const t = spoken.replace(/\s+/g, ' ').trim();
  if (!t) return raw;
  const line = `${speaker.trim() || '나'}: ${t}`;
  const base = raw.replace(/\s+$/, '');
  return base ? `${base}\n${line}` : line;
}

/** 받아쓰기 오류 코드 → 안내 문구 */
export function speechErrorText(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '마이크 권한이 꺼져 있어요. 브라우저(아이폰은 설정 → 사파리 → 마이크)에서 허용해 주세요.';
    case 'no-speech': return '말소리가 들리지 않았어요. 다시 눌러 말해 주세요.';
    case 'audio-capture': return '마이크를 찾지 못했어요. 다른 앱이 마이크를 쓰고 있는지 확인해 주세요.';
    case 'network': return '음성 인식에 인터넷 연결이 필요해요.';
    case 'aborted': return '';
    default: return '음성 인식이 멈췄어요. 다시 눌러 주세요.';
  }
}
