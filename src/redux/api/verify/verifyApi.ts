import type { IVerifyProofResponse } from "@/types/global";
import baseApi from "../baseApi";

export interface VerifyProofQueryParams {
  ref?: string;
  sig?: string;
  stmt?: string;
}

const verifyApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    verifyProof: builder.query<IVerifyProofResponse, VerifyProofQueryParams>({
      query: (params) => ({
        url: "/verify",
        params,
      }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useLazyVerifyProofQuery, useVerifyProofQuery } = verifyApi;
