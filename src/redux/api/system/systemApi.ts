import {
  ICreateSystemBackupPayload,
  IExecuteRestorePayload,
  IExecuteRestoreResponse,
  IExportSystemBackupPayload,
  IExportSystemBackupResponse,
  IPreviewRestorePayload,
  IPreviewRestoreResponse,
  ISiteConfigResponse,
  ISoftDeleteResponse,
  ISyncBackupsEmailPayload,
  ISyncBackupsEmailResponse,
  ISystemBackupResponse,
  ISystemBackupsQuery,
  ISystemBackupsResponse,
  ISystemOverviewResponse,
  ISystemPolicyResponse,
  IUpdateSiteConfigPayload,
  IUpdateSystemPolicyPayload,
} from "@/types/global";
import baseApi from "../baseApi";

const systemApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getSystemOverview: builder.query<ISystemOverviewResponse, void>({
      query: () => "/admin/system/overview",
      providesTags: ["System"],
    }),
    updateBackupPolicy: builder.mutation<
      ISystemPolicyResponse,
      IUpdateSystemPolicyPayload
    >({
      query: (body) => ({
        url: "/admin/system/policy",
        method: "PATCH",
        body,
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          const updatedPolicy = data?.data;
          if (updatedPolicy) {
            dispatch(
              systemApi.util.updateQueryData(
                "getSystemOverview",
                undefined,
                (draft) => {
                  if (draft?.data) {
                    draft.data.policy = updatedPolicy;
                  }
                },
              ),
            );
          }
        } catch {
          // Handled cleanly by component error toast
        }
      },
      invalidatesTags: ["System", "ActivityLogs"],
    }),
    getSystemBackups: builder.query<
      ISystemBackupsResponse,
      ISystemBackupsQuery | void
    >({
      query: (params) => ({
        url: "/admin/system/backups",
        params: params || undefined,
      }),
      providesTags: ["System"],
    }),
    createSystemBackup: builder.mutation<
      ISystemBackupResponse,
      ICreateSystemBackupPayload
    >({
      query: (body) => ({
        url: "/admin/system/backups",
        method: "POST",
        body,
      }),
      invalidatesTags: ["System", "ActivityLogs"],
    }),
    exportSystemBackup: builder.mutation<
      IExportSystemBackupResponse,
      IExportSystemBackupPayload
    >({
      query: (body) => ({
        url: "/admin/system/backups/export",
        method: "POST",
        body,
      }),
      invalidatesTags: ["ActivityLogs"],
    }),
    syncBackupsToEmail: builder.mutation<
      ISyncBackupsEmailResponse,
      ISyncBackupsEmailPayload
    >({
      query: (body) => ({
        url: "/admin/system/backups/sync-email",
        method: "POST",
        body,
      }),
      invalidatesTags: ["ActivityLogs"],
    }),
    previewSystemRestore: builder.mutation<
      IPreviewRestoreResponse,
      IPreviewRestorePayload
    >({
      query: (body) => ({
        url: "/admin/system/backups/preview",
        method: "POST",
        body,
      }),
    }),
    executeSystemRestore: builder.mutation<
      IExecuteRestoreResponse,
      IExecuteRestorePayload
    >({
      query: (body) => ({
        url: "/admin/system/backups/restore",
        method: "POST",
        body,
      }),
      invalidatesTags: [
        "System",
        "User",
        "Members",
        "PaymentAccounts",
        "MonthlyTargets",
        "Deposits",
        "Returns",
        "Transfers",
        "Charges",
        "ActivityLogs",
        "Dashboard",
        "SiteConfig",
      ],
    }),
    deleteSystemBackup: builder.mutation<ISoftDeleteResponse, string>({
      query: (id) => ({
        url: `/admin/system/backups/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["System", "ActivityLogs"],
    }),
    restoreSystemBackupRecord: builder.mutation<ISystemBackupResponse, string>({
      query: (id) => ({
        url: `/admin/system/backups/${id}/restore`,
        method: "PATCH",
      }),
      invalidatesTags: ["System", "ActivityLogs"],
    }),
    getSiteConfig: builder.query<ISiteConfigResponse, void>({
      query: () => "/site-config",
      providesTags: ["SiteConfig"],
      keepUnusedDataFor: 600,
    }),
    updateSiteConfig: builder.mutation<
      ISiteConfigResponse,
      IUpdateSiteConfigPayload
    >({
      query: (body) => ({
        url: "/admin/system/site-config",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["SiteConfig", "Dashboard", "ActivityLogs"],
    }),
    resetSiteConfig: builder.mutation<ISiteConfigResponse, void>({
      query: () => ({
        url: "/admin/system/site-config/reset",
        method: "POST",
      }),
      invalidatesTags: ["SiteConfig", "Dashboard", "ActivityLogs"],
    }),
  }),
});

export const {
  useGetSystemOverviewQuery,
  useUpdateBackupPolicyMutation,
  useGetSystemBackupsQuery,
  useCreateSystemBackupMutation,
  useExportSystemBackupMutation,
  useSyncBackupsToEmailMutation,
  usePreviewSystemRestoreMutation,
  useExecuteSystemRestoreMutation,
  useDeleteSystemBackupMutation,
  useRestoreSystemBackupRecordMutation,
  useGetSiteConfigQuery,
  useUpdateSiteConfigMutation,
  useResetSiteConfigMutation,
} = systemApi;
