import {
  IAutoNotificationRule,
  IAutoNotificationRulesResponse,
  IBaseResponse,
  INotificationCampaignPayload,
  INotificationCampaignResponse,
  INotificationCampaignsQuery,
  INotificationCampaignsResponse,
  INotificationConfigResponse,
  INotificationInboxResponse,
  INotificationPreferences,
  IUpdateNotificationCampaignPayload,
} from "@/types/global";
import baseApi from "../baseApi";

export interface ISubscribePushPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel?: string;
  platform?: "desktop" | "mobile";
}

export interface IUnsubscribePushPayload {
  endpoint?: string;
  subscriptionId?: string;
}

const notificationsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getNotificationConfig: builder.query<INotificationConfigResponse, void>({
      query: () => ({
        url: "/notifications/config",
      }),
      providesTags: ["Notifications"],
    }),

    subscribePush: builder.mutation<
      IBaseResponse<{ id: string; deviceLabel: string; platform: string }>,
      ISubscribePushPayload
    >({
      query: (body) => ({
        url: "/notifications/subscribe",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Notifications"],
    }),

    unsubscribePush: builder.mutation<
      IBaseResponse<{ removed: boolean }>,
      IUnsubscribePushPayload | void
    >({
      query: (body) => ({
        url: "/notifications/subscribe",
        method: "DELETE",
        body: body || {},
      }),
      invalidatesTags: ["Notifications"],
    }),

    updateNotificationPrefs: builder.mutation<
      IBaseResponse<INotificationPreferences>,
      Partial<INotificationPreferences>
    >({
      query: (body) => ({
        url: "/notifications/preferences",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Notifications"],
    }),

    sendTestPush: builder.mutation<
      IBaseResponse<{ devicesTargeted: number; acceptedCount: number }>,
      void
    >({
      query: () => ({
        url: "/notifications/test",
        method: "POST",
      }),
      invalidatesTags: ["Notifications"],
    }),

    getNotificationInbox: builder.query<
      INotificationInboxResponse,
      { page?: number; limit?: number; search?: string } | void
    >({
      query: (params) => ({
        url: "/notifications/inbox",
        params: params || undefined,
      }),
      providesTags: ["Notifications"],
    }),

    getNotificationCampaigns: builder.query<
      INotificationCampaignsResponse,
      INotificationCampaignsQuery | void
    >({
      query: (params) => ({
        url: "/notifications/campaigns",
        params: params || undefined,
      }),
      providesTags: ["Notifications"],
    }),

    getNotificationCampaignDetails: builder.query<
      INotificationCampaignResponse,
      string
    >({
      query: (id) => ({
        url: `/notifications/campaigns/${id}`,
      }),
      providesTags: ["Notifications"],
    }),

    createNotificationCampaign: builder.mutation<
      INotificationCampaignResponse,
      INotificationCampaignPayload
    >({
      query: (body) => ({
        url: "/notifications/campaigns",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Notifications", "ActivityLogs"],
    }),

    updateNotificationCampaign: builder.mutation<
      INotificationCampaignResponse,
      IUpdateNotificationCampaignPayload
    >({
      query: ({ id, ...body }) => ({
        url: `/notifications/campaigns/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Notifications", "ActivityLogs"],
    }),

    deleteNotificationCampaign: builder.mutation<
      IBaseResponse<{ deleted: boolean }>,
      string
    >({
      query: (id) => ({
        url: `/notifications/campaigns/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Notifications", "ActivityLogs"],
    }),

    restoreNotificationCampaign: builder.mutation<
      INotificationCampaignResponse,
      string
    >({
      query: (id) => ({
        url: `/notifications/campaigns/${id}/restore`,
        method: "PATCH",
      }),
      invalidatesTags: ["Notifications", "ActivityLogs"],
    }),

    getAutoNotificationRules: builder.query<
      IAutoNotificationRulesResponse,
      void
    >({
      query: () => ({
        url: "/notifications/rules",
      }),
      providesTags: ["Notifications", "System"],
    }),

    updateAutoNotificationRules: builder.mutation<
      IAutoNotificationRulesResponse,
      { rules: IAutoNotificationRule[] }
    >({
      query: (body) => ({
        url: "/notifications/rules",
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Notifications", "System", "ActivityLogs"],
    }),
  }),
});

export const {
  useGetNotificationConfigQuery,
  useSubscribePushMutation,
  useUnsubscribePushMutation,
  useUpdateNotificationPrefsMutation,
  useSendTestPushMutation,
  useGetNotificationInboxQuery,
  useGetNotificationCampaignsQuery,
  useGetNotificationCampaignDetailsQuery,
  useCreateNotificationCampaignMutation,
  useUpdateNotificationCampaignMutation,
  useDeleteNotificationCampaignMutation,
  useRestoreNotificationCampaignMutation,
  useGetAutoNotificationRulesQuery,
  useUpdateAutoNotificationRulesMutation,
} = notificationsApi;
