export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          role: string
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      attendance_records: {
        Row: {
          attendees: number
          created_at: string
          date: string
          id: string
          meeting_type: string
          month: string
          year: number
        }
        Insert: {
          attendees?: number
          created_at?: string
          date: string
          id?: string
          meeting_type: string
          month: string
          year: number
        }
        Update: {
          attendees?: number
          created_at?: string
          date?: string
          id?: string
          meeting_type?: string
          month?: string
          year?: number
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          is_active: boolean
          keys_auth: string
          keys_p256dh: string
          last_report_month: string | null
          last_report_updated_at: string | null
          last_report_year: number | null
          subscriber_name: string | null
          subscriber_name_norm: string | null
          updated_at: string
          user_email: string | null
        }
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          is_active?: boolean
          keys_auth: string
          keys_p256dh: string
          last_report_month?: string | null
          last_report_updated_at?: string | null
          last_report_year?: number | null
          subscriber_name?: string | null
          subscriber_name_norm?: string | null
          updated_at?: string
          user_email?: string | null
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          is_active?: boolean
          keys_auth?: string
          keys_p256dh?: string
          last_report_month?: string | null
          last_report_updated_at?: string | null
          last_report_year?: number | null
          subscriber_name?: string | null
          subscriber_name_norm?: string | null
          updated_at?: string
          user_email?: string | null
        }
        Relationships: []
      }
      service_reports: {
        Row: {
          bible_courses: number | null
          full_name: string
          hours: number | null
          id: string
          month: string
          notes: string | null
          participated: boolean
          role: Database["public"]["Enums"]["service_role"]
          status: Database["public"]["Enums"]["report_status"]
          submitted_at: string
          superintendent_id: string | null
          updated_at: string
          year: number
        }
        Insert: {
          bible_courses?: number | null
          full_name: string
          hours?: number | null
          id?: string
          month: string
          notes?: string | null
          participated?: boolean
          role: Database["public"]["Enums"]["service_role"]
          status?: Database["public"]["Enums"]["report_status"]
          submitted_at?: string
          superintendent_id?: string | null
          updated_at?: string
          year: number
        }
        Update: {
          bible_courses?: number | null
          full_name?: string
          hours?: number | null
          id?: string
          month?: string
          notes?: string | null
          participated?: boolean
          role?: Database["public"]["Enums"]["service_role"]
          status?: Database["public"]["Enums"]["report_status"]
          submitted_at?: string
          superintendent_id?: string | null
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "service_reports_superintendent_id_fkey"
            columns: ["superintendent_id"]
            isOneToOne: false
            referencedRelation: "superintendents"
            referencedColumns: ["id"]
          },
        ]
      }
      superintendents: {
        Row: {
          created_at: string
          group_number: number
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          group_number: number
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          group_number?: number
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      clear_all_service_reports: { Args: Record<PropertyKey, never>; Returns: undefined }
      is_admin_email: { Args: { p_email: string }; Returns: boolean }
      is_super_admin: { Args: { p_uid?: string }; Returns: boolean }
      list_admin_accounts: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
          full_name: string | null
          avatar_url: string | null
          role: string
          email: string
          created_at: string
          last_sign_in_at: string | null
        }[]
      }
      upsert_push_subscription: {
        Args: { p_endpoint: string; p_p256dh: string; p_auth: string; p_name?: string }
        Returns: undefined
      }
      set_push_subscription_active: {
        Args: { p_endpoint: string; p_active: boolean }
        Returns: undefined
      }
      get_push_subscription_active: { Args: { p_endpoint: string }; Returns: boolean }
      mark_push_subscription_reported: {
        Args: { p_endpoint: string; p_month: string; p_year: number; p_name?: string }
        Returns: undefined
      }
      set_admin_role: {
        Args: { target_user_id: string; new_role: string }
        Returns: undefined
      }
    }
    Enums: {
      report_status: "pending" | "reviewed" | "edited"
      service_role: "publicador" | "precursor_auxiliar" | "precursor_regular"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      report_status: ["pending", "reviewed", "edited"],
      service_role: ["publicador", "precursor_auxiliar", "precursor_regular"],
    },
  },
} as const
