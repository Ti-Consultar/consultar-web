import { createDreQueryApi } from "../../../Features/BalanceSheet/DreV2/api";
import { env } from "../../../config/env";
import { axiosInstanceWithToken } from "../config";

const api = createDreQueryApi((path, options) => axiosInstanceWithToken.get(`${env.api.mrp}${path}`, options));

export const getDreV2 = api.query;
export const getDreV2Details = api.details;
