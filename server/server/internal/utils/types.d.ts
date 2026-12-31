export type FilterConditionally<Source, Condition> = Pick<
  Source,
  { [K in keyof Source]: Source[K] extends Condition ? K : never }[keyof Source]
>;
export type KeyOfType<T, V> = keyof {
  [P in keyof T as T[P] extends V ? P : never]: unknown;
};

type EnumDictionary<T extends string | symbol | number, U> = {
  [K in T]: U;
};

export type Settings = {
  store: {
    showGamePanelTextDecoration: boolean;
  };
  generalSettings: {
    serverName: string;
    mLogoObjectId: string | null;
  };
  ps3netsrv: {
    enabled: boolean;
    bindAddress: string;
    port: number;
  };
  auditLogs: {
    cleanupEnabled: boolean;
    retentionDays: number;
    cleanupIntervalHours: number;
  };
};
