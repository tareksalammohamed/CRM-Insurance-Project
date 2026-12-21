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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action_type: Database["public"]["Enums"]["action_type"]
          created_at: string | null
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: string | null
          new_values: Json | null
          old_values: Json | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_type: Database["public"]["Enums"]["action_type"]
          created_at?: string | null
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: string | null
          new_values?: Json | null
          old_values?: Json | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          action_type?: Database["public"]["Enums"]["action_type"]
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: string | null
          new_values?: Json | null
          old_values?: Json | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_appointment_checkins: {
        Row: {
          agent_id: string
          appointment_time: string
          checked_in_at: string | null
          client_name: string
          created_at: string | null
          entered_by: string
          id: string
          latitude: number | null
          longitude: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          appointment_time: string
          checked_in_at?: string | null
          client_name: string
          created_at?: string | null
          entered_by: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          updated_at?: string | null
        }
        Update: {
          agent_id?: string
          appointment_time?: string
          checked_in_at?: string | null
          client_name?: string
          created_at?: string | null
          entered_by?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_appointment_checkins_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_appointment_checkins_entered_by_fkey"
            columns: ["entered_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_provider_models: {
        Row: {
          context_length: number | null
          fetched_at: string
          id: string
          is_free: boolean
          model_id: string
          model_name: string | null
          provider: string
        }
        ComputedFields: never
        Insert: {
          context_length?: number | null
          fetched_at?: string
          id?: string
          is_free?: boolean
          model_id: string
          model_name?: string | null
          provider: string
        }
        Update: {
          context_length?: number | null
          fetched_at?: string
          id?: string
          is_free?: boolean
          model_id?: string
          model_name?: string | null
          provider?: string
        }
        Relationships: []
      }
      ai_provider_runtime_stats: {
        Row: {
          avg_latency_ms: number | null
          consecutive_failures: number
          cooldown_until: string | null
          failure_count: number
          last_failure_at: string | null
          last_latency_ms: number | null
          last_runtime_error: string | null
          last_success_at: string | null
          provider: string
          success_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avg_latency_ms?: number | null
          consecutive_failures?: number
          cooldown_until?: string | null
          failure_count?: number
          last_failure_at?: string | null
          last_latency_ms?: number | null
          last_runtime_error?: string | null
          last_success_at?: string | null
          provider: string
          success_count?: number
          updated_at?: string
        }
        Update: {
          avg_latency_ms?: number | null
          consecutive_failures?: number
          cooldown_until?: string | null
          failure_count?: number
          last_failure_at?: string | null
          last_latency_ms?: number | null
          last_runtime_error?: string | null
          last_success_at?: string | null
          provider?: string
          success_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_provider_runtime_stats_provider_fkey"
            columns: ["provider"]
            isOneToOne: true
            referencedRelation: "ai_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      ai_provider_usage_daily: {
        Row: {
          capacity_error_count: number
          completion_tokens: number
          failure_count: number
          last_used_at: string
          latency_ms_sum: number
          model: string
          prompt_tokens: number
          provider: string
          purpose: string
          request_count: number
          success_count: number
          total_tokens: number
          usage_date: string
        }
        ComputedFields: never
        Insert: {
          capacity_error_count?: number
          completion_tokens?: number
          failure_count?: number
          last_used_at?: string
          latency_ms_sum?: number
          model: string
          prompt_tokens?: number
          provider: string
          purpose?: string
          request_count?: number
          success_count?: number
          total_tokens?: number
          usage_date?: string
        }
        Update: {
          capacity_error_count?: number
          completion_tokens?: number
          failure_count?: number
          last_used_at?: string
          latency_ms_sum?: number
          model?: string
          prompt_tokens?: number
          provider?: string
          purpose?: string
          request_count?: number
          success_count?: number
          total_tokens?: number
          usage_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_provider_usage_daily_provider_fkey"
            columns: ["provider"]
            isOneToOne: false
            referencedRelation: "ai_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      ai_providers: {
        Row: {
          account_id: string | null
          api_key: string | null
          created_at: string
          default_model: string | null
          display_name: string
          enabled: boolean
          id: string
          last_error: string | null
          last_tested_at: string | null
          priority: number
          provider: string
          provider_type: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          api_key?: string | null
          created_at?: string
          default_model?: string | null
          display_name: string
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_tested_at?: string | null
          priority?: number
          provider: string
          provider_type?: string
          status?: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          api_key?: string | null
          created_at?: string
          default_model?: string | null
          display_name?: string
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_tested_at?: string | null
          priority?: number
          provider?: string
          provider_type?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_settings: {
        Row: {
          active_model: string | null
          active_provider: string | null
          ai_enabled: boolean
          id: string
          models_updated_at: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active_model?: string | null
          active_provider?: string | null
          ai_enabled?: boolean
          id?: string
          models_updated_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active_model?: string | null
          active_provider?: string | null
          ai_enabled?: boolean
          id?: string
          models_updated_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      app_jobs: {
        Row: {
          branch_id: string | null
          completed_at: string | null
          created_at: string
          id: string
          job_type: string
          message: string | null
          metadata: NonNullable<Json>
          progress_current: number
          progress_total: number
          stage: string | null
          started_at: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          job_type: string
          message?: string | null
          metadata?: NonNullable<Json>
          progress_current?: number
          progress_total?: number
          stage?: string | null
          started_at?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          job_type?: string
          message?: string | null
          metadata?: NonNullable<Json>
          progress_current?: number
          progress_total?: number
          stage?: string | null
          started_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_jobs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          created_at: string | null
          id: string
          is_active: boolean
          is_headquarters: boolean
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_active?: boolean
          is_headquarters?: boolean
          name: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          is_active?: boolean
          is_headquarters?: boolean
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      closing_period_extensions: {
        Row: {
          created_at: string
          created_by: string
          extended_until: string
          history: NonNullable<Json>
          id: string
          month: string
          reason: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          extended_until: string
          history?: NonNullable<Json>
          id?: string
          month: string
          reason: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          created_at?: string
          created_by?: string
          extended_until?: string
          history?: NonNullable<Json>
          id?: string
          month?: string
          reason?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "closing_period_extensions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "closing_period_extensions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_rate_schedule: {
        Row: {
          effective_from: string
          renewal_percent: number
          updated_at: string
          updated_by: string | null
          year1_percent: number
        }
        ComputedFields: never
        Insert: {
          effective_from: string
          renewal_percent: number
          updated_at?: string
          updated_by?: string | null
          year1_percent: number
        }
        Update: {
          effective_from?: string
          renewal_percent?: number
          updated_at?: string
          updated_by?: string | null
          year1_percent?: number
        }
        Relationships: []
      }
      customer_followups: {
        Row: {
          author_id: string | null
          close_note: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          customer_id: string
          id: string
          installment_id: string | null
          kind: string
          next_action: string | null
          next_date: string | null
          notes: string
          outcome: string
          payment_month: string | null
          policy_id: string | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          close_note?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          customer_id: string
          id?: string
          installment_id?: string | null
          kind: string
          next_action?: string | null
          next_date?: string | null
          notes: string
          outcome: string
          payment_month?: string | null
          policy_id?: string | null
        }
        Update: {
          author_id?: string | null
          close_note?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          installment_id?: string | null
          kind?: string
          next_action?: string | null
          next_date?: string | null
          notes?: string
          outcome?: string
          payment_month?: string | null
          policy_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_followups_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_followups_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_followups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_followups_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_followups_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "policies"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          assignment_group_id: string | null
          birth_date: string | null
          created_at: string | null
          deposit_amount: number | null
          id: string
          insurance_amount: number | null
          is_imported: boolean
          marital_status: Database["public"]["Enums"]["marital_status"] | null
          name: string
          national_id: string | null
          occupation: string | null
          owner_id: string
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          phone: string | null
          request_expiry_note: string | null
          request_expiry_reason: string | null
          request_manually_expired: boolean
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          assignment_group_id?: string | null
          birth_date?: string | null
          created_at?: string | null
          deposit_amount?: number | null
          id?: string
          insurance_amount?: number | null
          is_imported?: boolean
          marital_status?: Database["public"]["Enums"]["marital_status"] | null
          name: string
          national_id?: string | null
          occupation?: string | null
          owner_id: string
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          phone?: string | null
          request_expiry_note?: string | null
          request_expiry_reason?: string | null
          request_manually_expired?: boolean
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          assignment_group_id?: string | null
          birth_date?: string | null
          created_at?: string | null
          deposit_amount?: number | null
          id?: string
          insurance_amount?: number | null
          is_imported?: boolean
          marital_status?: Database["public"]["Enums"]["marital_status"] | null
          name?: string
          national_id?: string | null
          occupation?: string | null
          owner_id?: string
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          phone?: string | null
          request_expiry_note?: string | null
          request_expiry_reason?: string | null
          request_manually_expired?: boolean
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_agent_stats: {
        Row: {
          agent_id: string
          appointments_actual: number
          appointments_quality: string | null
          calls_actual: number
          calls_to_appointments: number
          created_at: string | null
          entered_by: string
          id: string
          is_outdoor: boolean
          new_clients: number
          punctuality_ok: boolean
          report_date: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          appointments_actual?: number
          appointments_quality?: string | null
          calls_actual?: number
          calls_to_appointments?: number
          created_at?: string | null
          entered_by: string
          id?: string
          is_outdoor?: boolean
          new_clients?: number
          punctuality_ok: boolean
          report_date?: string
          updated_at?: string | null
        }
        Update: {
          agent_id?: string
          appointments_actual?: number
          appointments_quality?: string | null
          calls_actual?: number
          calls_to_appointments?: number
          created_at?: string | null
          entered_by?: string
          id?: string
          is_outdoor?: boolean
          new_clients?: number
          punctuality_ok?: boolean
          report_date?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "daily_agent_stats_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_agent_stats_entered_by_fkey"
            columns: ["entered_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      import_job_checkpoints: {
        Row: {
          branch_id: string | null
          created_at: string
          document_kind: string | null
          excluded_rows: number[]
          file_fingerprint: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string | null
          job_id: string
          parsed_rows: NonNullable<Json>
          phase: string
          processed_pages: number
          total_pages: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          document_kind?: string | null
          excluded_rows?: number[]
          file_fingerprint: string
          file_name: string
          file_path: string
          file_size?: number
          file_type?: string | null
          job_id: string
          parsed_rows?: NonNullable<Json>
          phase?: string
          processed_pages?: number
          total_pages?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          document_kind?: string | null
          excluded_rows?: number[]
          file_fingerprint?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string | null
          job_id?: string
          parsed_rows?: NonNullable<Json>
          phase?: string
          processed_pages?: number
          total_pages?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_job_checkpoints_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_job_checkpoints_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "app_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_job_checkpoints_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      import_job_completed_rows: {
        Row: {
          completed_at: string
          job_id: string
          policy_number: string | null
          row_number: number
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          job_id: string
          policy_number?: string | null
          row_number: number
        }
        Update: {
          completed_at?: string
          job_id?: string
          policy_number?: string | null
          row_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "import_job_completed_rows_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "app_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      installments: {
        Row: {
          amount: number
          created_at: string | null
          due_date: string
          id: string
          installment_number: number
          is_first: boolean
          is_historical: boolean
          paid_at: string | null
          policy_id: string
          status: Database["public"]["Enums"]["installment_status"]
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          due_date: string
          id?: string
          installment_number: number
          is_first?: boolean
          is_historical?: boolean
          paid_at?: string | null
          policy_id: string
          status?: Database["public"]["Enums"]["installment_status"]
          updated_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string | null
          due_date?: string
          id?: string
          installment_number?: number
          is_first?: boolean
          is_historical?: boolean
          paid_at?: string | null
          policy_id?: string
          status?: Database["public"]["Enums"]["installment_status"]
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "installments_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "policies"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_closings: {
        Row: {
          closed_at: string
          closed_by_user_id: string
          created_at: string | null
          id: string
          is_open: boolean
          month: string
          notes: string | null
          opened_at: string | null
          opened_by_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string
          closed_by_user_id: string
          created_at?: string | null
          id?: string
          is_open?: boolean
          month: string
          notes?: string | null
          opened_at?: string | null
          opened_by_user_id?: string | null
        }
        Update: {
          closed_at?: string
          closed_by_user_id?: string
          created_at?: string | null
          id?: string
          is_open?: boolean
          month?: string
          notes?: string | null
          opened_at?: string | null
          opened_by_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "monthly_closings_closed_by_user_id_fkey"
            columns: ["closed_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monthly_closings_opened_by_user_id_fkey"
            columns: ["opened_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          is_read: boolean
          message: string
          read_at: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_read?: boolean
          message: string
          read_at?: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_read?: boolean
          message?: string
          read_at?: string | null
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      offline_operations: {
        Row: {
          created_at: string | null
          entity_id: string | null
          operation_id: string
          operation_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          entity_id?: string | null
          operation_id: string
          operation_type: string
          user_id?: string
        }
        Update: {
          created_at?: string | null
          entity_id?: string | null
          operation_id?: string
          operation_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "offline_operations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by_user_id: string | null
          closing_extension_id: string | null
          closing_month: string | null
          created_at: string | null
          id: string
          installment_id: string
          is_cancelled: boolean
          is_historical: boolean
          paid_at: string
          paid_by_user_id: string
          payment_month: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_user_id?: string | null
          closing_extension_id?: string | null
          closing_month?: string | null
          created_at?: string | null
          id?: string
          installment_id: string
          is_cancelled?: boolean
          is_historical?: boolean
          paid_at?: string
          paid_by_user_id: string
          payment_month: string
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_user_id?: string | null
          closing_extension_id?: string | null
          closing_month?: string | null
          created_at?: string | null
          id?: string
          installment_id?: string
          is_cancelled?: boolean
          is_historical?: boolean
          paid_at?: string
          paid_by_user_id?: string
          payment_month?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_cancelled_by_user_id_fkey"
            columns: ["cancelled_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_closing_extension_id_fkey"
            columns: ["closing_extension_id"]
            isOneToOne: false
            referencedRelation: "closing_period_extensions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_paid_by_user_id_fkey"
            columns: ["paid_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_activity_targets: {
        Row: {
          appointments_daily_target: number
          calls_daily_target: number
          created_at: string | null
          id: string
          new_clients_weekly_target: number
          singleton: boolean
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          appointments_daily_target?: number
          calls_daily_target?: number
          created_at?: string | null
          id?: string
          new_clients_weekly_target?: number
          singleton?: boolean
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          appointments_daily_target?: number
          calls_daily_target?: number
          created_at?: string | null
          id?: string
          new_clients_weekly_target?: number
          singleton?: boolean
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_activity_targets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      policies: {
        Row: {
          assignment_group_id: string | null
          branch_id: string
          cancelled_at: string | null
          created_at: string | null
          customer_id: string
          group_sequence: number | null
          group_size: number | null
          group_total_sum_assured: number | null
          id: string
          nature: Database["public"]["Enums"]["policy_nature"]
          notes: string | null
          owner_id: string
          payment_method: Database["public"]["Enums"]["payment_method"]
          policy_group_id: string | null
          policy_number: string
          policy_type: Database["public"]["Enums"]["policy_type"]
          premium_amount: number
          split_from_policy_id: string | null
          split_into_group_id: string | null
          start_date: string
          status: Database["public"]["Enums"]["policy_status"]
          sum_assured: number | null
          suspended_at: string | null
          suspended_reason: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_group_id?: string | null
          branch_id: string
          cancelled_at?: string | null
          created_at?: string | null
          customer_id: string
          group_sequence?: number | null
          group_size?: number | null
          group_total_sum_assured?: number | null
          id?: string
          nature?: Database["public"]["Enums"]["policy_nature"]
          notes?: string | null
          owner_id: string
          payment_method: Database["public"]["Enums"]["payment_method"]
          policy_group_id?: string | null
          policy_number: string
          policy_type: Database["public"]["Enums"]["policy_type"]
          premium_amount: number
          split_from_policy_id?: string | null
          split_into_group_id?: string | null
          start_date: string
          status?: Database["public"]["Enums"]["policy_status"]
          sum_assured?: number | null
          suspended_at?: string | null
          suspended_reason?: string | null
          updated_at?: string | null
        }
        Update: {
          assignment_group_id?: string | null
          branch_id?: string
          cancelled_at?: string | null
          created_at?: string | null
          customer_id?: string
          group_sequence?: number | null
          group_size?: number | null
          group_total_sum_assured?: number | null
          id?: string
          nature?: Database["public"]["Enums"]["policy_nature"]
          notes?: string | null
          owner_id?: string
          payment_method?: Database["public"]["Enums"]["payment_method"]
          policy_group_id?: string | null
          policy_number?: string
          policy_type?: Database["public"]["Enums"]["policy_type"]
          premium_amount?: number
          split_from_policy_id?: string | null
          split_into_group_id?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["policy_status"]
          sum_assured?: number | null
          suspended_at?: string | null
          suspended_reason?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "policies_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policies_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policies_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policies_split_from_policy_id_fkey"
            columns: ["split_from_policy_id"]
            isOneToOne: false
            referencedRelation: "policies"
            referencedColumns: ["id"]
          },
        ]
      }
      promo_codes: {
        Row: {
          code: string
          created_at: string | null
          discount_id: string
          id: string
          is_active: boolean
          usage_count: number
          usage_limit: number | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string | null
          discount_id: string
          id?: string
          is_active?: boolean
          usage_count?: number
          usage_limit?: number | null
        }
        Update: {
          code?: string
          created_at?: string | null
          discount_id?: string
          id?: string
          is_active?: boolean
          usage_count?: number
          usage_limit?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "promo_codes_discount_id_fkey"
            columns: ["discount_id"]
            isOneToOne: false
            referencedRelation: "subscription_discounts"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          expiration_time: number | null
          id: string
          last_seen_at: string
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          expiration_time?: number | null
          id?: string
          last_seen_at?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          expiration_time?: number | null
          id?: string
          last_seen_at?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          company_logo_url: string | null
          company_name: string | null
          created_at: string | null
          id: string
          notification_days_before: number | null
          overdue_months_to_suspend: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_logo_url?: string | null
          company_name?: string | null
          created_at?: string | null
          id?: string
          notification_days_before?: number | null
          overdue_months_to_suspend?: number | null
          updated_at?: string | null
        }
        Update: {
          company_logo_url?: string | null
          company_name?: string | null
          created_at?: string | null
          id?: string
          notification_days_before?: number | null
          overdue_months_to_suspend?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      subscription_discounts: {
        Row: {
          created_at: string | null
          created_by: string | null
          ends_at: string | null
          id: string
          is_active: boolean
          name: string
          starts_at: string | null
          target_duration_ids: string[] | null
          target_roles: Database["public"]["Enums"]["user_role"][] | null
          target_user_ids: string[] | null
          type: Database["public"]["Enums"]["subscription_discount_type"]
          usage_count: number
          usage_limit: number | null
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          name: string
          starts_at?: string | null
          target_duration_ids?: string[] | null
          target_roles?: Database["public"]["Enums"]["user_role"][] | null
          target_user_ids?: string[] | null
          type: Database["public"]["Enums"]["subscription_discount_type"]
          usage_count?: number
          usage_limit?: number | null
          value: number
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          name?: string
          starts_at?: string | null
          target_duration_ids?: string[] | null
          target_roles?: Database["public"]["Enums"]["user_role"][] | null
          target_user_ids?: string[] | null
          type?: Database["public"]["Enums"]["subscription_discount_type"]
          usage_count?: number
          usage_limit?: number | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscription_discounts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_durations: {
        Row: {
          created_at: string | null
          id: string
          is_active: boolean
          is_default: boolean
          key: string
          label: string
          months: number
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          key: string
          label: string
          months: number
          sort_order?: number
        }
        Update: {
          created_at?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          key?: string
          label?: string
          months?: number
          sort_order?: number
        }
        Relationships: []
      }
      subscription_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string | null
          id: string
          notes: string | null
          payment_id: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string | null
          id?: string
          notes?: string | null
          payment_id?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string | null
          id?: string
          notes?: string | null
          payment_id?: string | null
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_logs_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_logs_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "subscription_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_logs_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount_final: number
          amount_original: number
          created_at: string | null
          discount_id: string | null
          duration_id: string
          id: string
          included_user_ids: string[]
          ocr_extracted: Json | null
          ocr_match_status: string | null
          ocr_mismatch_reasons: string[] | null
          payer_user_id: string
          payment_method: Database["public"]["Enums"]["subscription_payment_method"]
          promo_code_id: string | null
          receipt_url: string
          reference_number: string | null
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["subscription_payment_request_status"]
        }
        ComputedFields: never
        Insert: {
          amount_final?: number
          amount_original?: number
          created_at?: string | null
          discount_id?: string | null
          duration_id: string
          id?: string
          included_user_ids?: string[]
          ocr_extracted?: Json | null
          ocr_match_status?: string | null
          ocr_mismatch_reasons?: string[] | null
          payer_user_id: string
          payment_method: Database["public"]["Enums"]["subscription_payment_method"]
          promo_code_id?: string | null
          receipt_url: string
          reference_number?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["subscription_payment_request_status"]
        }
        Update: {
          amount_final?: number
          amount_original?: number
          created_at?: string | null
          discount_id?: string | null
          duration_id?: string
          id?: string
          included_user_ids?: string[]
          ocr_extracted?: Json | null
          ocr_match_status?: string | null
          ocr_mismatch_reasons?: string[] | null
          payer_user_id?: string
          payment_method?: Database["public"]["Enums"]["subscription_payment_method"]
          promo_code_id?: string | null
          receipt_url?: string
          reference_number?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["subscription_payment_request_status"]
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_duration_id_fkey"
            columns: ["duration_id"]
            isOneToOne: false
            referencedRelation: "subscription_durations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_payer_user_id_fkey"
            columns: ["payer_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plan_prices: {
        Row: {
          duration_id: string
          id: string
          is_active: boolean
          price: number
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          duration_id: string
          id?: string
          is_active?: boolean
          price?: number
          role: Database["public"]["Enums"]["user_role"]
          updated_at?: string | null
        }
        Update: {
          duration_id?: string
          id?: string
          is_active?: boolean
          price?: number
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_plan_prices_duration_id_fkey"
            columns: ["duration_id"]
            isOneToOne: false
            referencedRelation: "subscription_durations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_settings: {
        Row: {
          created_at: string | null
          default_duration_id: string | null
          grace_period_days: number
          id: string
          instapay_enabled: boolean
          instapay_name: string | null
          instapay_number: string | null
          qr_code_url: string | null
          subscriptions_enabled: boolean
          trial_enabled: boolean
          trial_months: number
          updated_at: string | null
          vodafone_cash_enabled: boolean
          vodafone_cash_name: string | null
          vodafone_cash_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          default_duration_id?: string | null
          grace_period_days?: number
          id?: string
          instapay_enabled?: boolean
          instapay_name?: string | null
          instapay_number?: string | null
          qr_code_url?: string | null
          subscriptions_enabled?: boolean
          trial_enabled?: boolean
          trial_months?: number
          updated_at?: string | null
          vodafone_cash_enabled?: boolean
          vodafone_cash_name?: string | null
          vodafone_cash_number?: string | null
        }
        Update: {
          created_at?: string | null
          default_duration_id?: string | null
          grace_period_days?: number
          id?: string
          instapay_enabled?: boolean
          instapay_name?: string | null
          instapay_number?: string | null
          qr_code_url?: string | null
          subscriptions_enabled?: boolean
          trial_enabled?: boolean
          trial_months?: number
          updated_at?: string | null
          vodafone_cash_enabled?: boolean
          vodafone_cash_name?: string | null
          vodafone_cash_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_settings_default_duration_id_fkey"
            columns: ["default_duration_id"]
            isOneToOne: false
            referencedRelation: "subscription_durations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          activated_by: string | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          duration_id: string | null
          id: string
          is_trial_used: boolean
          status: Database["public"]["Enums"]["subscription_status"]
          trial_end_date: string | null
          trial_start_date: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activated_by?: string | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          duration_id?: string | null
          id?: string
          is_trial_used?: boolean
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_end_date?: string | null
          trial_start_date?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          activated_by?: string | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          duration_id?: string | null
          id?: string
          is_trial_used?: boolean
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_end_date?: string | null
          trial_start_date?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_activated_by_fkey"
            columns: ["activated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_duration_id_fkey"
            columns: ["duration_id"]
            isOneToOne: false
            referencedRelation: "subscription_durations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_operations: {
        Row: {
          created_at: string
          entity_id: string | null
          entity_type: string
          error_message: string | null
          operation_id: string
          operation_type: string
          payload: Json | null
          processed_at: string
          result: Json | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id?: string | null
          entity_type: string
          error_message?: string | null
          operation_id: string
          operation_type: string
          payload?: Json | null
          processed_at?: string
          result?: Json | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          error_message?: string | null
          operation_id?: string
          operation_type?: string
          payload?: Json | null
          processed_at?: string
          result?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_operations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_branch_roles: {
        Row: {
          assignment_group_id: string
          assignment_name: string | null
          branch_id: string
          created_at: string | null
          id: string
          is_primary: boolean
          manager_assignment_group_id: string | null
          manager_id: string | null
          role: Database["public"]["Enums"]["user_role"]
          target: number
          updated_at: string | null
          user_id: string
          valid_from_month: string
          valid_to_month: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_group_id?: string
          assignment_name?: string | null
          branch_id: string
          created_at?: string | null
          id?: string
          is_primary?: boolean
          manager_assignment_group_id?: string | null
          manager_id?: string | null
          role: Database["public"]["Enums"]["user_role"]
          target?: number
          updated_at?: string | null
          user_id: string
          valid_from_month?: string
          valid_to_month?: string | null
        }
        Update: {
          assignment_group_id?: string
          assignment_name?: string | null
          branch_id?: string
          created_at?: string | null
          id?: string
          is_primary?: boolean
          manager_assignment_group_id?: string | null
          manager_id?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          target?: number
          updated_at?: string | null
          user_id?: string
          valid_from_month?: string
          valid_to_month?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_branch_roles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_branch_roles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_branch_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          avatar_url: string | null
          created_at: string | null
          deleted_at: string | null
          email: string
          id: string
          is_active: boolean
          last_login: string | null
          manager_id: string | null
          name: string
          phone: string | null
          registration_number: string | null
          role: Database["public"]["Enums"]["user_role"]
          target: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string | null
          deleted_at?: string | null
          email: string
          id: string
          is_active?: boolean
          last_login?: string | null
          manager_id?: string | null
          name: string
          phone?: string | null
          registration_number?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          target?: number | null
          updated_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string | null
          deleted_at?: string | null
          email?: string
          id?: string
          is_active?: boolean
          last_login?: string | null
          manager_id?: string | null
          name?: string
          phone?: string | null
          registration_number?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          target?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "users_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      webauthn_challenges: {
        Row: {
          challenge: string
          created_at: string
          expires_at: string
          id: string
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          challenge: string
          created_at?: string
          expires_at?: string
          id?: string
          type: string
          user_id?: string | null
        }
        Update: {
          challenge?: string
          created_at?: string
          expires_at?: string
          id?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webauthn_challenges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      webauthn_credentials: {
        Row: {
          backed_up: boolean
          counter: number
          created_at: string
          credential_id: string
          device_label: string | null
          device_type: string | null
          id: string
          last_used_at: string | null
          public_key: string
          transports: string[] | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          backed_up?: boolean
          counter?: number
          created_at?: string
          credential_id: string
          device_label?: string | null
          device_type?: string | null
          id?: string
          last_used_at?: string | null
          public_key: string
          transports?: string[] | null
          user_id: string
        }
        Update: {
          backed_up?: boolean
          counter?: number
          created_at?: string
          credential_id?: string
          device_label?: string | null
          device_type?: string | null
          id?: string
          last_used_at?: string | null
          public_key?: string
          transports?: string[] | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "webauthn_credentials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      year2_payments: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by_user_id: string | null
          created_at: string | null
          id: string
          is_cancelled: boolean
          notes: string | null
          paid_by_user_id: string
          payment_date: string
          payment_month: string
          policy_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_user_id?: string | null
          created_at?: string | null
          id?: string
          is_cancelled?: boolean
          notes?: string | null
          paid_by_user_id: string
          payment_date?: string
          payment_month: string
          policy_id: string
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_user_id?: string | null
          created_at?: string | null
          id?: string
          is_cancelled?: boolean
          notes?: string | null
          paid_by_user_id?: string
          payment_date?: string
          payment_month?: string
          policy_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "year2_payments_cancelled_by_user_id_fkey"
            columns: ["cancelled_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "year2_payments_paid_by_user_id_fkey"
            columns: ["paid_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "year2_payments_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "policies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      closing_payments: {
        Row: {
          accounting_month: string | null
          amount: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by_user_id: string | null
          closing_extension_id: string | null
          closing_month: string | null
          created_at: string | null
          id: string | null
          installment_id: string | null
          is_cancelled: boolean | null
          is_historical: boolean | null
          paid_at: string | null
          paid_by_user_id: string | null
          payment_month: string | null
        }
        ComputedFields: never
        Insert: {
          accounting_month?: never
          amount?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_user_id?: string | null
          closing_extension_id?: string | null
          closing_month?: string | null
          created_at?: string | null
          id?: string | null
          installment_id?: string | null
          is_cancelled?: boolean | null
          is_historical?: boolean | null
          paid_at?: string | null
          paid_by_user_id?: string | null
          payment_month?: string | null
        }
        Update: {
          accounting_month?: never
          amount?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_user_id?: string | null
          closing_extension_id?: string | null
          closing_month?: string | null
          created_at?: string | null
          id?: string | null
          installment_id?: string | null
          is_cancelled?: boolean | null
          is_historical?: boolean | null
          paid_at?: string | null
          paid_by_user_id?: string | null
          payment_month?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_cancelled_by_user_id_fkey"
            columns: ["cancelled_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_closing_extension_id_fkey"
            columns: ["closing_extension_id"]
            isOneToOne: false
            referencedRelation: "closing_period_extensions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_paid_by_user_id_fkey"
            columns: ["paid_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_followup_status: {
        Row: {
          author_id: string | null
          author_name: string | null
          branch_id: string | null
          close_note: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string | null
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          due_date: string | null
          followup_status: string | null
          id: string | null
          installment_id: string | null
          installment_number: number | null
          kind: string | null
          next_action: string | null
          next_date: string | null
          notes: string | null
          outcome: string | null
          owner_id: string | null
          payment_month: string | null
          policy_id: string | null
          policy_number: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "customer_followups_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_followups_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_followups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_followups_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_followups_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "policies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "policies_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _next_available_policy_numbers: {
        Args: { p_base_number: string; p_count: number }
        Returns: string[]
      }
      ai_get_settings: { Args: Record<PropertyKey, never>; Returns: Json }
      ai_set_enabled: { Args: { p_enabled: boolean }; Returns: undefined }
      ai_upsert_provider: {
        Args: {
          p_account_id?: string
          p_account_id_changed?: boolean
          p_api_key?: string
          p_enabled?: boolean
          p_key_changed?: boolean
          p_priority?: number
          p_provider: string
        }
        Returns: undefined
      }
      approve_subscription_payment: {
        Args: { p_payment_id: string }
        Returns: undefined
      }
      assignment_is_active: {
        Args: { p_assignment_group_id: string; p_month: string }
        Returns: boolean
      }
      auto_cancel_overdue_policies: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      can_delete_customer: { Args: { p_customer_id: string }; Returns: boolean }
      can_delete_policy: { Args: { p_policy_id: string }; Returns: boolean }
      can_open_assignment_record: {
        Args: { p_assignment_group_id: string; p_owner_id: string }
        Returns: boolean
      }
      cancel_installment_payment_op: {
        Args: {
          p_cancel_reason: string
          p_installment_id: string
          p_operation_id: string
        }
        Returns: Json
      }
      cancel_severely_overdue_policies: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      check_in_own_appointment: {
        Args: {
          p_appointment_id: string
          p_latitude: number
          p_longitude: number
        }
        Returns: {
          agent_id: string
          appointment_time: string
          checked_in_at: string | null
          client_name: string
          created_at: string | null
          entered_by: string
          id: string
          latitude: number | null
          longitude: number | null
          updated_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "agent_appointment_checkins"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      check_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      cleanup_expired_webauthn_challenges: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_import_resume_metadata: {
        Args: { p_job_id: string }
        Returns: undefined
      }
      create_customer_op: {
        Args: {
          p_address: string
          p_birth_date: string
          p_deposit_amount?: number
          p_insurance_amount?: number
          p_marital_status: Database["public"]["Enums"]["marital_status"]
          p_name: string
          p_national_id: string
          p_occupation: string
          p_operation_id: string
          p_owner_id: string
          p_payment_method?: Database["public"]["Enums"]["payment_method"]
          p_phone: string
        }
        Returns: Json
      }
      create_due_notifications: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      create_month_closing_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      create_policy_group_op: {
        Args: {
          p_customer_id: string
          p_notes: string
          p_operation_id: string
          p_owner_id: string
          p_payment_method: Database["public"]["Enums"]["payment_method"]
          p_policy_numbers: string[]
          p_policy_type: Database["public"]["Enums"]["policy_type"]
          p_premium_amounts: number[]
          p_start_date: string
          p_sum_assured: number
          p_sum_assured_chunks: number[]
        }
        Returns: Json
      }
      create_policy_op: {
        Args: {
          p_customer_id: string
          p_notes: string
          p_operation_id: string
          p_owner_id: string
          p_payment_method: Database["public"]["Enums"]["payment_method"]
          p_policy_number: string
          p_policy_type: Database["public"]["Enums"]["policy_type"]
          p_premium_amount: number
          p_start_date: string
          p_sum_assured: number
        }
        Returns: Json
      }
      delete_policy_safe: { Args: { p_policy_id: string }; Returns: undefined }
      end_user_assignment: {
        Args: { p_assignment_id: string; p_effective_month: string }
        Returns: undefined
      }
      enqueue_ai_provider_refresh: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      find_ancestor_by_role: {
        Args: {
          p_start_id: string
          p_target_role: Database["public"]["Enums"]["user_role"]
        }
        Returns: string
      }
      find_ancestor_by_role_branch_aware: {
        Args: {
          p_branch_id: string
          p_start_id: string
          p_target_role: Database["public"]["Enums"]["user_role"]
        }
        Returns: string
      }
      generate_installments: {
        Args: {
          p_payment_method: Database["public"]["Enums"]["payment_method"]
          p_policy_id: string
          p_premium_amount: number
          p_start_date: string
        }
        Returns: undefined
      }
      get_ai_refresh_server_config: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_ai_usage_summary: {
        Args: { p_caller_id: string; p_days?: number }
        Returns: Json
      }
      get_assignment_group_subtree: {
        Args: { p_as_of_month?: string; p_assignment_group_id: string }
        Returns: string[]
      }
      get_assignment_subtree: {
        Args: { p_as_of_month?: string; p_assignment_group_id: string }
        Returns: string[]
      }
      get_collection_page: {
        Args: {
          p_branch_id: string
          p_filter: string
          p_month: string
          p_owner_id: string
          p_page: number
          p_search: string
          p_sub_type: string
        }
        Returns: Json
      }
      get_collection_report: {
        Args: { p_end_date: string; p_start_date: string; p_user_id?: string }
        Returns: {
          agent_id: string
          agent_name: string
          collected_amount: number
          new_production: number
          payments_count: number
        }[]
      }
      get_dashboard_stats: { Args: { p_user_id?: string }; Returns: Json }
      get_email_by_phone: { Args: { p_phone: string }; Returns: string }
      get_my_manager_name: { Args: Record<PropertyKey, never>; Returns: string }
      get_my_manager_name_branch_aware: {
        Args: { p_branch_id?: string }
        Returns: string
      }
      get_my_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string | null
          created_at: string | null
          deleted_at: string | null
          email: string
          id: string
          is_active: boolean
          last_login: string | null
          manager_id: string | null
          name: string
          phone: string | null
          registration_number: string | null
          role: Database["public"]["Enums"]["user_role"]
          target: number | null
          updated_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "users"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_my_subscription_lock_state: {
        Args: Record<PropertyKey, never>
        Returns: {
          grace_period_days: number
          is_locked: boolean
          period_end: string
          status: string
        }[]
      }
      get_operational_reporting_month: {
        Args: Record<PropertyKey, never>
        Returns: {
          cairo_date: string
          calendar_month: string
          extended_until: string
          reporting_month: string
          server_now: string
          valid_until: string
        }[]
      }
      get_org_node_production: {
        Args: { p_month_start: string; p_user_ids: string[] }
        Returns: {
          production: number
          user_id: string
        }[]
      }
      get_org_node_production_branch_aware: {
        Args: {
          p_branch_id?: string
          p_month_start: string
          p_user_ids: string[]
        }
        Returns: {
          production: number
          user_id: string
        }[]
      }
      get_payable_subordinates: {
        Args: { p_payer_id: string }
        Returns: {
          current_period_end: string
          is_active: boolean
          is_trial_used: boolean
          manager_id: string
          name: string
          role: Database["public"]["Enums"]["user_role"]
          subscription_status: Database["public"]["Enums"]["subscription_status"]
          user_id: string
        }[]
      }
      get_role_level: {
        Args: { r: Database["public"]["Enums"]["user_role"] }
        Returns: number
      }
      get_system_health: { Args: { p_caller_id: string }; Returns: Json }
      get_target_progress: {
        Args: { p_month?: string; p_user_id?: string }
        Returns: Json
      }
      get_user_ancestors: { Args: { p_user_id: string }; Returns: string[] }
      get_user_subtree: { Args: { user_id: string }; Returns: string[] }
      get_user_subtree_branch_aware_at_month: {
        Args: { p_as_of_month: string; p_branch_id: string; p_user_id: string }
        Returns: string[]
      }
      get_user_subtree_branch_aware: {
        Args: { branch_id?: string; user_id: string }
        Returns: string[]
      }
      get_web_push_server_config: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      import_policy_row: {
        Args: {
          p_address: string
          p_agent_name: string
          p_birth_date: string
          p_customer_name: string
          p_marital_status: string
          p_national_id: string
          p_notes: string
          p_occupation: string
          p_payment_method: string
          p_phone: string
          p_policy_number: string
          p_policy_type: string
          p_premium_amount: number
          p_start_date: string
          p_sum_assured: number
        }
        Returns: Json
      }
      import_policy_row_resumable: {
        Args: {
          p_branch_id?: string
          p_job_id: string
          p_payload: Json
          p_row_number: number
        }
        Returns: Json
      }
      import_policy_row_v2: {
        Args: {
          p_address: string
          p_agent_id: string
          p_agent_name: string
          p_birth_date: string
          p_branch_id?: string
          p_customer_name: string
          p_marital_status: string
          p_national_id: string
          p_notes: string
          p_occupation: string
          p_payment_method: string
          p_phone: string
          p_policy_number: string
          p_policy_type: string
          p_premium_amount: number
          p_start_date: string
          p_sum_assured: number
        }
        Returns: Json
      }
      is_main_branch: { Args: { p_branch_id: string }; Returns: boolean }
      is_month_closed: { Args: { check_month: string }; Returns: boolean }
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      log_activity: {
        Args: {
          p_action: Database["public"]["Enums"]["action_type"]
          p_entity_id?: string
          p_entity_type: string
          p_new_values?: Json
          p_old_values?: Json
        }
        Returns: undefined
      }
      log_subscription_action: {
        Args: {
          p_action: string
          p_notes?: string
          p_payment_id?: string
          p_target_user_id?: string
        }
        Returns: undefined
      }
      mark_customer_request_expired: {
        Args: { p_customer_id: string }
        Returns: undefined
      }
      mark_customer_request_expired_with_reason: {
        Args: {
          p_customer_id: string
          p_note: string
          p_operation_id: string
          p_reason: string
        }
        Returns: undefined
      }
      mark_historical_installments_paid: {
        Args: { p_paid_by_user_id?: string; p_policy_id: string }
        Returns: undefined
      }
      mark_stale_app_jobs_interrupted: {
        Args: { p_after_minutes?: number }
        Returns: number
      }
      notify_users: {
        Args: {
          p_entity_id?: string
          p_entity_type?: string
          p_message: string
          p_title: string
          p_type: Database["public"]["Enums"]["notification_type"]
          p_user_ids: string[]
        }
        Returns: undefined
      }
      pay_installment_op: {
        Args: {
          p_amount: number
          p_installment_id: string
          p_operation_id: string
          p_paid_at: string
          p_payment_month: string
        }
        Returns: Json
      }
      reactivate_policy: { Args: { p_policy_id: string }; Returns: undefined }
      record_ai_provider_runtime: {
        Args: {
          p_cooldown_seconds?: number
          p_error?: string
          p_latency_ms?: number
          p_provider: string
          p_success: boolean
        }
        Returns: undefined
      }
      record_ai_provider_usage: {
        Args: {
          p_capacity_error?: boolean
          p_completion_tokens?: number
          p_latency_ms?: number
          p_model: string
          p_prompt_tokens?: number
          p_provider: string
          p_purpose: string
          p_success: boolean
          p_total_tokens?: number
        }
        Returns: undefined
      }
      reject_subscription_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: undefined
      }
      set_closing_period_extension: {
        Args: {
          p_expected_until?: string
          p_extended_until: string
          p_month: string
          p_reason: string
        }
        Returns: Json
      }
      suspend_policy: {
        Args: { p_policy_id: string; p_reason: string }
        Returns: undefined
      }
      transfer_user: {
        Args: { p_new_manager_id: string; p_user_id: string }
        Returns: undefined
      }
      transfer_user_assignment: {
        Args: {
          p_assignment_group_id: string
          p_effective_month: string
          p_new_manager_id: string
        }
        Returns: string
      }
      transfer_assignment_subtree_to_branch: {
        Args: {
          p_assignment_group_id: string
          p_effective_month: string
          p_new_branch_id: string
          p_new_manager_assignment_group_id: string | null
          p_new_manager_id: string | null
        }
        Returns: string
      }
      transfer_user_assignment_to_group: {
        Args: {
          p_assignment_group_id: string
          p_effective_month: string
          p_new_manager_assignment_group_id: string
          p_new_manager_id: string
          p_new_role: Database["public"]["Enums"]["user_role"]
        }
        Returns: string
      }
      update_customer_op: {
        Args: {
          p_address: string
          p_birth_date: string
          p_customer_id: string
          p_deposit_amount?: number
          p_expected_updated_at: string
          p_insurance_amount?: number
          p_marital_status: Database["public"]["Enums"]["marital_status"]
          p_name: string
          p_national_id: string
          p_occupation: string
          p_operation_id: string
          p_owner_id: string
          p_payment_method?: Database["public"]["Enums"]["payment_method"]
          p_phone: string
        }
        Returns: Json
      }
      update_overdue_installments: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      update_policy_op: {
        Args: {
          p_customer_id: string
          p_expected_updated_at: string
          p_notes: string
          p_operation_id: string
          p_payment_method: Database["public"]["Enums"]["payment_method"]
          p_policy_id: string
          p_policy_number: string
          p_policy_type: Database["public"]["Enums"]["policy_type"]
          p_premium_amount: number
          p_start_date: string
          p_sum_assured: number
        }
        Returns: Json
      }
      update_user_assignment: {
        Args: {
          p_assignment_id: string
          p_assignment_name: string
          p_manager_assignment_group_id: string
          p_manager_id: string
          p_role: Database["public"]["Enums"]["user_role"]
          p_target: number
        }
        Returns: undefined
      }
    }
    Enums: {
      action_type:
        | "login"
        | "logout"
        | "user_create"
        | "user_update"
        | "user_delete"
        | "user_transfer"
        | "user_disable"
        | "user_enable"
        | "customer_create"
        | "customer_update"
        | "customer_delete"
        | "policy_create"
        | "policy_update"
        | "policy_suspend"
        | "policy_reactivate"
        | "policy_cancel"
        | "payment_create"
        | "payment_cancel"
        | "month_close"
        | "month_open"
        | "settings_update"
        | "role_update"
        | "target_update"
        | "policy_delete"
        | "year2_payment_create"
        | "year2_payment_cancel"
        | "policy_auto_cancel"
        | "backup_export"
        | "message_delete_all"
        | "ai_settings_update"
        | "ai_provider_update"
        | "ai_provider_test"
      installment_status: "pending" | "paid" | "overdue"
      marital_status: "single" | "married" | "divorced" | "widowed"
      notification_type:
        | "due_today"
        | "due_this_week"
        | "overdue"
        | "policy_suspended"
        | "policy_reactivated"
        | "payment_received"
        | "payment_cancelled"
        | "subscription_approved"
        | "subscription_rejected"
        | "subscription_expiring_soon"
        | "subscription_expired"
        | "user_created"
        | "user_updated"
        | "user_disabled"
        | "user_enabled"
        | "user_deleted"
        | "customer_created"
        | "policy_created"
        | "policy_cancelled"
        | "month_closing_upcoming"
        | "month_closing_completed"
        | "new_message"
        | "message_mention"
      payment_method: "monthly" | "quarterly" | "semi_annual" | "annual"
      policy_nature: "new" | "existing"
      policy_status: "active" | "suspended" | "cancelled"
      policy_type:
        | "quadruple"
        | "protection_investment"
        | "mixed"
        | "installments"
        | "pension_peace"
      subscription_discount_type: "percentage" | "fixed"
      subscription_payment_method: "instapay" | "vodafone_cash"
      subscription_payment_request_status:
        | "submitted"
        | "ocr_verified"
        | "ocr_mismatch"
        | "approved"
        | "rejected"
      subscription_status:
        | "trial"
        | "active"
        | "expired"
        | "pending_payment"
        | "suspended"
      user_role:
        | "super_admin"
        | "development_manager"
        | "general_supervisor"
        | "supervisor"
        | "group_leader"
        | "agent"
        | "premium_agent"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      action_type: [
        "login",
        "logout",
        "user_create",
        "user_update",
        "user_delete",
        "user_transfer",
        "user_disable",
        "user_enable",
        "customer_create",
        "customer_update",
        "customer_delete",
        "policy_create",
        "policy_update",
        "policy_suspend",
        "policy_reactivate",
        "policy_cancel",
        "payment_create",
        "payment_cancel",
        "month_close",
        "month_open",
        "settings_update",
        "role_update",
        "target_update",
        "policy_delete",
        "year2_payment_create",
        "year2_payment_cancel",
        "policy_auto_cancel",
        "backup_export",
        "message_delete_all",
        "ai_settings_update",
        "ai_provider_update",
        "ai_provider_test",
      ],
      installment_status: ["pending", "paid", "overdue"],
      marital_status: ["single", "married", "divorced", "widowed"],
      notification_type: [
        "due_today",
        "due_this_week",
        "overdue",
        "policy_suspended",
        "policy_reactivated",
        "payment_received",
        "payment_cancelled",
        "subscription_approved",
        "subscription_rejected",
        "subscription_expiring_soon",
        "subscription_expired",
        "user_created",
        "user_updated",
        "user_disabled",
        "user_enabled",
        "user_deleted",
        "customer_created",
        "policy_created",
        "policy_cancelled",
        "month_closing_upcoming",
        "month_closing_completed",
        "new_message",
        "message_mention",
      ],
      payment_method: ["monthly", "quarterly", "semi_annual", "annual"],
      policy_nature: ["new", "existing"],
      policy_status: ["active", "suspended", "cancelled"],
      policy_type: [
        "quadruple",
        "protection_investment",
        "mixed",
        "installments",
        "pension_peace",
      ],
      subscription_discount_type: ["percentage", "fixed"],
      subscription_payment_method: ["instapay", "vodafone_cash"],
      subscription_payment_request_status: [
        "submitted",
        "ocr_verified",
        "ocr_mismatch",
        "approved",
        "rejected",
      ],
      subscription_status: [
        "trial",
        "active",
        "expired",
        "pending_payment",
        "suspended",
      ],
      user_role: [
        "super_admin",
        "development_manager",
        "general_supervisor",
        "supervisor",
        "group_leader",
        "agent",
        "premium_agent",
      ],
    },
  },
} as const
