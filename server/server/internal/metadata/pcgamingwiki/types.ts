import { type } from "arktype";

export interface PCGamingWikiParseRawPage {
  parse: {
    title: string;
    pageid: number;
    revid: number;
    displaytitle: string;
    externallinks: string[];
    images: string[];
    text: {
      "*": string;
    };
  };
}

export interface PCGamingWikiPage {
  PageID: string;
  PageName: string;
}

export interface PCGamingWikiSearchStub extends PCGamingWikiPage {
  "Cover URL": string | null;
  Released: string | null;
  Released__precision: string | null;
}

export interface PCGamingWikiGame extends PCGamingWikiSearchStub {
  Developers: string | string[] | null;
  Publishers: string | string[] | null;
  Series: string | null;
  Perspectives: string | string[] | null;
  Genres: string | string[] | null;
  "Art styles": string | string[] | null;
  Themes: string | string[] | null;
  Modes: string | string[] | null;
  Pacing: string | string[] | null;
}

export interface PCGamingWikiCompany extends PCGamingWikiPage {
  Parent: string | null;
  Founded: string | null;
  Website: string | null;
  Founded__precision: string | null;
  Defunct__precision: string | null;
}

export interface PCGamingWikiCargoResult<T> {
  cargoquery: [
    {
      title: T;
    },
  ];
  error?: {
    code?: string;
    info?: string;
    errorclass?: string;
    "*"?: string;
  };
}

export interface PCGamingWikiLoginToken {
  query: {
    tokens: {
      logintoken: string;
    };
  };
}

export interface PCGamingWikiLoginResult {
  login: {
    result: string;
    reason?: string;
  };
}

export type StringArrayKeys<T> = {
  [K in keyof T]: T[K] extends string | string[] | null ? K : never;
}[keyof T];

export const ratingProviderReview = type({
  rating: "string.integer.parse",
});

export interface PCGamingWikiPageContent {
  shortIntro: string;
  introduction: string;
  reception: import("../types").GameMetadataRating[];
  coverImage: string | undefined;
}
