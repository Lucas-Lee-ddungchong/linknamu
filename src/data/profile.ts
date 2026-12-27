// 페이지에 표시할 내용. 이 파일만 고치면 됩니다.
export type LinkItem = {
  /** 클릭 수를 저장하는 키. 한번 정하면 바꾸지 마세요. */
  id: string;
  title: string;
  url: string;
};

export type Profile = {
  name: string;
  bio: string;
  /** public 폴더 기준 경로. 예: "/profile.jpg". 없으면 이름 첫 글자를 표시합니다. */
  photo?: string;
  links: LinkItem[];
};

// TODO: 링크는 예시입니다. 실제 내용으로 바꾸세요.
export const profile: Profile = {
  name: "이승희",
  bio: "영어 교육과 마케팅 현장에서 사람을 모으고 성장을 돕는 기획을 해왔습니다.",
  links: [
    { id: "blog", title: "블로그", url: "https://example.com/blog" },
    { id: "instagram", title: "Instagram", url: "https://www.instagram.com/" },
    { id: "github", title: "GitHub", url: "https://github.com/" },
  ],
};
