import { compile } from "path-to-regexp";
export const oauthModule = (sdk) => {
    const type = {};
    const methods = {
        type,
        authorize(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "authorize");
                const method = "get";
                const toPath = compile("oauth/authorize");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        consent(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "consent");
                const method = "post";
                const toPath = compile("oauth/consent");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        token(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "token");
                const method = "post";
                const toPath = compile("oauth/token");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        revoke(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "revoke");
                const method = "post";
                const toPath = compile("oauth/revoke");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        register(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "register");
                const method = "post";
                const toPath = compile("oauth/register");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        clientInfo(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "clientInfo");
                const method = "get";
                const toPath = compile("oauth/client");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        consents(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "consents");
                const method = "get";
                const toPath = compile("oauth/consents");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        revokeConsent(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "revokeConsent");
                const method = "delete";
                const toPath = compile("oauth/consents/:id");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        userinfo(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "userinfo");
                const method = "all";
                const toPath = compile("oauth/userinfo");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
        jwks(data) {
            return sdk.resolveAxiosResponse(async () => {
                sdk.checkPermission("oauth", "jwks");
                const method = "get";
                const toPath = compile("oauth/jwks");
                const requestPayload = {
                    method,
                    url: toPath(sdk.resolvePathParams(data?.params)),
                    params: data?.query,
                    data: data?.body,
                    signal: data?.signal,
                    ...(data?.axiosConfig
                        ? sdk.resolveAxiosConfig(data.axiosConfig)
                        : undefined),
                };
                sdk.log("Sending Request:", requestPayload);
                const res = await sdk._axios.request(requestPayload);
                return res;
            }, data);
        },
    };
    methods.authorize.__scope = "oauth";
    methods.consent.__scope = "oauth";
    methods.token.__scope = "oauth";
    methods.revoke.__scope = "oauth";
    methods.register.__scope = "oauth";
    methods.clientInfo.__scope = "oauth";
    methods.consents.__scope = "oauth";
    methods.revokeConsent.__scope = "oauth";
    methods.userinfo.__scope = "oauth";
    methods.jwks.__scope = "oauth";
    sdk["_moduleGroup"].set(methods, "OAuth");
    return methods;
};
