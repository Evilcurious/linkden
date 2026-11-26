declare module 'imapflow' {
  export interface ImapFlowOptions {
    host: string;
    port?: number;
    secure?: boolean;
    auth: { user: string; pass?: string; accessToken?: string };
    logger?: false | Record<string, unknown>;
    tls?: Record<string, unknown>;
    socketTimeout?: number;
  }

  export interface FetchQuery {
    uid?: boolean;
    envelope?: boolean;
    source?: boolean | { start?: number; maxLength?: number };
    bodyStructure?: boolean;
    flags?: boolean;
    internalDate?: boolean;
  }

  export interface FetchMessageObject {
    uid: number;
    seq: number;
    envelope?: { subject?: string; from?: { address?: string; name?: string }[]; date?: Date };
    source?: Buffer;
    flags?: Set<string>;
    internalDate?: Date;
  }

  export interface SearchObject {
    since?: Date;
    before?: Date;
    uid?: string;
    seq?: string;
    seen?: boolean;
    unanswered?: boolean;
    from?: string;
    subject?: string;
    body?: string;
    all?: boolean;
    or?: SearchObject[];
  }

  export interface MailboxLockObject {
    path: string;
    release: () => void;
  }

  export class ImapFlow {
    constructor(options: ImapFlowOptions);
    connect(): Promise<void>;
    logout(): Promise<void>;
    close(): void;
    getMailboxLock(path: string): Promise<MailboxLockObject>;
    search(query: SearchObject, options?: { uid?: boolean }): Promise<number[] | false>;
    fetch(
      range: string | number[] | SearchObject,
      query: FetchQuery,
      options?: { uid?: boolean; changedSince?: bigint },
    ): AsyncIterableIterator<FetchMessageObject>;
    mailbox: false | { path: string; exists: number; uidValidity: bigint };
  }
}
