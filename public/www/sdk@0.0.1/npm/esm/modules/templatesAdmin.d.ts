import type { TRequestOptions } from "../types.js";
import type { BaseSDK } from "../base.js";
export type saveSystemVersion$params = {
    id?: string;
};
export type saveSystemVersion$body = {
    dockerfile?: string | undefined;
    compose?: string | undefined;
    inputs?: {
        key: string;
        label: string;
        description?: string | undefined;
        type: "string" | "number" | "boolean" | "select" | "secret" | "file";
        default?: (string | number | boolean) | undefined;
        required?: boolean;
        options?: string[] | undefined;
        generate?: ("password") | undefined;
    }[];
    defaults?: {
        port?: number | undefined;
        healthcheckPath?: string | undefined;
        startCommand?: string | undefined;
        buildCommand?: string | undefined;
        cpuLimit?: number | undefined;
        memLimitMb?: number | undefined;
    };
    cachePaths?: string[];
    changelog?: string | undefined;
};
export type saveSystemVersion$return = {
    version: number;
};
export declare const templatesAdminModule: (sdk: typeof BaseSDK) => {
    readonly type: {
        saveSystemVersion$params: saveSystemVersion$params;
        saveSystemVersion$body: saveSystemVersion$body;
        saveSystemVersion$return: saveSystemVersion$return;
    };
    readonly saveSystemVersion: (data: {
        params: saveSystemVersion$params;
        query?: undefined;
        body: saveSystemVersion$body;
    } & TRequestOptions<saveSystemVersion$return>) => {
        readonly raw: Promise<import("axios").AxiosResponse<saveSystemVersion$return, any, {}, any>>;
        readonly data: Promise<saveSystemVersion$return>;
        then: <TResult1 = saveSystemVersion$return, TResult2 = never>(onfulfilled?: ((value: saveSystemVersion$return) => TResult1 | PromiseLike<TResult1>) | null | undefined, onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null | undefined) => Promise<TResult1 | TResult2>;
        catch: <TResult = never>(onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | null | undefined) => Promise<saveSystemVersion$return | TResult>;
        finally: (onfinally?: (() => void) | null | undefined) => Promise<saveSystemVersion$return>;
    };
};
//# sourceMappingURL=templatesAdmin.d.ts.map