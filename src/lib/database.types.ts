export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      appointments: {
        Row: {
          authorization_id: string | null;
          buffer_after_minutes: number;
          buffer_before_minutes: number;
          cancelled_at: string | null;
          created_at: string;
          ends_at: string;
          id: string;
          invite_sequence: number;
          invite_uid: string;
          location: string | null;
          notes: string | null;
          on_work_calendar: boolean;
          owner_id: string;
          provider: string | null;
          send_to_work_calendar: boolean;
          starts_at: string;
          title: string;
          visit_summary: string | null;
          status: Database['public']['Enums']['appointment_status'] | null;
        };
        ComputedFields: 'status';
        Insert: {
          authorization_id?: string | null;
          buffer_after_minutes?: number;
          buffer_before_minutes?: number;
          cancelled_at?: string | null;
          created_at?: string;
          ends_at: string;
          id?: string;
          invite_sequence?: number;
          invite_uid?: string;
          location?: string | null;
          notes?: string | null;
          on_work_calendar?: boolean;
          owner_id?: string;
          provider?: string | null;
          send_to_work_calendar?: boolean;
          starts_at: string;
          title: string;
          visit_summary?: string | null;
        };
        Update: {
          authorization_id?: string | null;
          buffer_after_minutes?: number;
          buffer_before_minutes?: number;
          cancelled_at?: string | null;
          created_at?: string;
          ends_at?: string;
          id?: string;
          invite_sequence?: number;
          invite_uid?: string;
          location?: string | null;
          notes?: string | null;
          on_work_calendar?: boolean;
          owner_id?: string;
          provider?: string | null;
          send_to_work_calendar?: boolean;
          starts_at?: string;
          title?: string;
          visit_summary?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'appointments_authorization_fkey';
            columns: ['owner_id', 'authorization_id'];
            isOneToOne: false;
            referencedRelation: 'authorizations';
            referencedColumns: ['owner_id', 'id'];
          },
        ];
      };
      authorizations: {
        Row: {
          archived_at: string | null;
          covers: string;
          created_at: string;
          expires_on: string;
          id: string;
          issued_on: string | null;
          owner_id: string;
          reference_number: string;
          renews_authorization_id: string | null;
          stock_item_id: string | null;
          type: Database['public']['Enums']['authorization_type'];
          renewed: boolean | null;
        };
        ComputedFields: 'renewed';
        Insert: {
          archived_at?: string | null;
          covers: string;
          created_at?: string;
          expires_on: string;
          id?: string;
          issued_on?: string | null;
          owner_id?: string;
          reference_number: string;
          renews_authorization_id?: string | null;
          stock_item_id?: string | null;
          type: Database['public']['Enums']['authorization_type'];
        };
        Update: {
          archived_at?: string | null;
          covers?: string;
          created_at?: string;
          expires_on?: string;
          id?: string;
          issued_on?: string | null;
          owner_id?: string;
          reference_number?: string;
          renews_authorization_id?: string | null;
          stock_item_id?: string | null;
          type?: Database['public']['Enums']['authorization_type'];
        };
        Relationships: [
          {
            foreignKeyName: 'authorizations_renews_fkey';
            columns: ['owner_id', 'renews_authorization_id'];
            isOneToOne: false;
            referencedRelation: 'authorizations';
            referencedColumns: ['owner_id', 'id'];
          },
          {
            foreignKeyName: 'authorizations_stock_item_fkey';
            columns: ['owner_id', 'stock_item_id'];
            isOneToOne: false;
            referencedRelation: 'stock_items';
            referencedColumns: ['owner_id', 'id'];
          },
        ];
      };
      dose_reminder_doses: {
        Row: {
          dose_id: string;
          dose_reminder_id: string;
          owner_id: string;
        };
        ComputedFields: never;
        Insert: {
          dose_id: string;
          dose_reminder_id: string;
          owner_id?: string;
        };
        Update: {
          dose_id?: string;
          dose_reminder_id?: string;
          owner_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dose_reminder_doses_dose_fkey';
            columns: ['owner_id', 'dose_id'];
            isOneToOne: false;
            referencedRelation: 'doses';
            referencedColumns: ['owner_id', 'id'];
          },
          {
            foreignKeyName: 'dose_reminder_doses_reminder_fkey';
            columns: ['owner_id', 'dose_reminder_id'];
            isOneToOne: false;
            referencedRelation: 'dose_reminders';
            referencedColumns: ['owner_id', 'id'];
          },
        ];
      };
      dose_reminders: {
        Row: {
          id: string;
          owner_id: string;
          sent_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          owner_id?: string;
          sent_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      dose_schedules: {
        Row: {
          created_at: string;
          effective_from: string;
          effective_to: string | null;
          id: string;
          interval_days: number | null;
          owner_id: string;
          pattern: Database['public']['Enums']['dose_schedule_pattern'];
          stock_item_id: string;
          weekdays: number[] | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          effective_from: string;
          effective_to?: string | null;
          id?: string;
          interval_days?: number | null;
          owner_id?: string;
          pattern: Database['public']['Enums']['dose_schedule_pattern'];
          stock_item_id: string;
          weekdays?: number[] | null;
        };
        Update: {
          created_at?: string;
          effective_from?: string;
          effective_to?: string | null;
          id?: string;
          interval_days?: number | null;
          owner_id?: string;
          pattern?: Database['public']['Enums']['dose_schedule_pattern'];
          stock_item_id?: string;
          weekdays?: number[] | null;
        };
        Relationships: [
          {
            foreignKeyName: 'dose_schedules_stock_item_fkey';
            columns: ['owner_id', 'stock_item_id'];
            isOneToOne: false;
            referencedRelation: 'stock_items';
            referencedColumns: ['owner_id', 'id'];
          },
        ];
      };
      dose_times: {
        Row: {
          amount: number;
          dose_schedule_id: string;
          id: string;
          owner_id: string;
          time_of_day: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          dose_schedule_id: string;
          id?: string;
          owner_id?: string;
          time_of_day: string;
        };
        Update: {
          amount?: number;
          dose_schedule_id?: string;
          id?: string;
          owner_id?: string;
          time_of_day?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dose_times_dose_schedule_fkey';
            columns: ['owner_id', 'dose_schedule_id'];
            isOneToOne: false;
            referencedRelation: 'dose_schedules';
            referencedColumns: ['owner_id', 'id'];
          },
        ];
      };
      doses: {
        Row: {
          amount: number;
          answered_at: string | null;
          dose_schedule_id: string | null;
          due_at: string | null;
          id: string;
          next_reminder_at: string | null;
          owner_id: string;
          reminded_at: string | null;
          status: Database['public']['Enums']['dose_status'];
          status_changed_at: string;
          stock_item_id: string;
          taken_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          answered_at?: string | null;
          dose_schedule_id?: string | null;
          due_at?: string | null;
          id?: string;
          next_reminder_at?: string | null;
          owner_id?: string;
          reminded_at?: string | null;
          status?: Database['public']['Enums']['dose_status'];
          status_changed_at?: string;
          stock_item_id: string;
          taken_at?: string | null;
        };
        Update: {
          amount?: number;
          answered_at?: string | null;
          dose_schedule_id?: string | null;
          due_at?: string | null;
          id?: string;
          next_reminder_at?: string | null;
          owner_id?: string;
          reminded_at?: string | null;
          status?: Database['public']['Enums']['dose_status'];
          status_changed_at?: string;
          stock_item_id?: string;
          taken_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'doses_dose_schedule_fkey';
            columns: ['owner_id', 'dose_schedule_id'];
            isOneToOne: false;
            referencedRelation: 'dose_schedules';
            referencedColumns: ['owner_id', 'id'];
          },
          {
            foreignKeyName: 'doses_stock_item_fkey';
            columns: ['owner_id', 'stock_item_id'];
            isOneToOne: false;
            referencedRelation: 'stock_items';
            referencedColumns: ['owner_id', 'id'];
          },
        ];
      };
      outbox: {
        Row: {
          attempts: number;
          claimed_at: string | null;
          created_at: string;
          failed_at: string | null;
          id: string;
          kind: Database['public']['Enums']['outbox_kind'];
          last_error: string | null;
          next_attempt_at: string;
          owner_id: string;
          payload: NonNullable<Json>;
          sent_at: string | null;
          status: Database['public']['Enums']['outbox_status'];
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          claimed_at?: string | null;
          created_at?: string;
          failed_at?: string | null;
          id?: string;
          kind: Database['public']['Enums']['outbox_kind'];
          last_error?: string | null;
          next_attempt_at?: string;
          owner_id?: string;
          payload: NonNullable<Json>;
          sent_at?: string | null;
          status?: Database['public']['Enums']['outbox_status'];
        };
        Update: {
          attempts?: number;
          claimed_at?: string | null;
          created_at?: string;
          failed_at?: string | null;
          id?: string;
          kind?: Database['public']['Enums']['outbox_kind'];
          last_error?: string | null;
          next_attempt_at?: string;
          owner_id?: string;
          payload?: NonNullable<Json>;
          sent_at?: string | null;
          status?: Database['public']['Enums']['outbox_status'];
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          app_origin: string;
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          label: string | null;
          last_success_at: string | null;
          owner_id: string;
          p256dh: string;
        };
        ComputedFields: never;
        Insert: {
          app_origin: string;
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          label?: string | null;
          last_success_at?: string | null;
          owner_id?: string;
          p256dh: string;
        };
        Update: {
          app_origin?: string;
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          label?: string | null;
          last_success_at?: string | null;
          owner_id?: string;
          p256dh?: string;
        };
        Relationships: [];
      };
      restocks: {
        Row: {
          authorization_id: string | null;
          created_at: string;
          id: string;
          note: string | null;
          owner_id: string;
          quantity: number;
          restocked_on: string;
          stock_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          authorization_id?: string | null;
          created_at?: string;
          id?: string;
          note?: string | null;
          owner_id?: string;
          quantity: number;
          restocked_on: string;
          stock_item_id: string;
        };
        Update: {
          authorization_id?: string | null;
          created_at?: string;
          id?: string;
          note?: string | null;
          owner_id?: string;
          quantity?: number;
          restocked_on?: string;
          stock_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'restocks_authorization_fkey';
            columns: ['owner_id', 'authorization_id'];
            isOneToOne: false;
            referencedRelation: 'authorizations';
            referencedColumns: ['owner_id', 'id'];
          },
          {
            foreignKeyName: 'restocks_stock_item_fkey';
            columns: ['owner_id', 'stock_item_id'];
            isOneToOne: false;
            referencedRelation: 'stock_items';
            referencedColumns: ['owner_id', 'id'];
          },
        ];
      };
      settings: {
        Row: {
          authorization_lead_days: number[];
          daily_alert_time: string;
          owner_id: string;
          work_calendar_email: string | null;
        };
        ComputedFields: never;
        Insert: {
          authorization_lead_days?: number[];
          daily_alert_time?: string;
          owner_id?: string;
          work_calendar_email?: string | null;
        };
        Update: {
          authorization_lead_days?: number[];
          daily_alert_time?: string;
          owner_id?: string;
          work_calendar_email?: string | null;
        };
        Relationships: [];
      };
      stock_counts: {
        Row: {
          counted_at: string;
          counted_quantity: number;
          id: string;
          owner_id: string;
          previous_quantity: number;
          stock_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          counted_at?: string;
          counted_quantity: number;
          id?: string;
          owner_id?: string;
          previous_quantity: number;
          stock_item_id: string;
        };
        Update: {
          counted_at?: string;
          counted_quantity?: number;
          id?: string;
          owner_id?: string;
          previous_quantity?: number;
          stock_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_counts_stock_item_fkey';
            columns: ['owner_id', 'stock_item_id'];
            isOneToOne: false;
            referencedRelation: 'stock_items';
            referencedColumns: ['owner_id', 'id'];
          },
        ];
      };
      stock_items: {
        Row: {
          archived_at: string | null;
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['stock_item_kind'];
          low_stock_threshold: number;
          name: string;
          owner_id: string;
          pack_size: number | null;
          quantity: number;
          strength: string | null;
          unit: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          kind: Database['public']['Enums']['stock_item_kind'];
          low_stock_threshold?: number;
          name: string;
          owner_id?: string;
          pack_size?: number | null;
          quantity?: number;
          strength?: string | null;
          unit: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          kind?: Database['public']['Enums']['stock_item_kind'];
          low_stock_threshold?: number;
          name?: string;
          owner_id?: string;
          pack_size?: number | null;
          quantity?: number;
          strength?: string | null;
          unit?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      alerts: {
        Row: {
          authorization_id: string | null;
          kind: string | null;
          lead_days: number | null;
          message: string | null;
          needs_stock_count: boolean | null;
          stock_item_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      delivery_problems: {
        Row: {
          failed_at: string | null;
          id: string;
          kind: Database['public']['Enums']['outbox_kind'];
          last_error: string | null;
        };
        ComputedFields: never;
        Insert: {
          failed_at?: string | null;
          id?: string | null;
          kind?: Database['public']['Enums']['outbox_kind'] | null;
          last_error?: string | null;
        };
        Update: {
          failed_at?: string | null;
          id?: string | null;
          kind?: Database['public']['Enums']['outbox_kind'] | null;
          last_error?: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      answer_as_needed_dose: {
        Args: { amount: number; answer_id: string; stock_item_id: string; tapped_at: string };
        Returns: Json;
      };
      answer_dose: {
        Args: {
          answer_id: string;
          dose_schedule_id: string;
          due_at: string;
          status: Database['public']['Enums']['dose_status'];
          tapped_at: string;
        };
        Returns: Json;
      };
      archive_authorization: {
        Args: { authorization_id: string };
        Returns: {
          archived_at: string | null;
          covers: string;
          created_at: string;
          expires_on: string;
          id: string;
          issued_on: string | null;
          owner_id: string;
          reference_number: string;
          renews_authorization_id: string | null;
          stock_item_id: string | null;
          type: Database['public']['Enums']['authorization_type'];
        };
        SetofOptions: {
          from: '*';
          to: 'authorizations';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      archive_stock_item: {
        Args: { stock_item_id: string };
        Returns: {
          archived_at: string | null;
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['stock_item_kind'];
          low_stock_threshold: number;
          name: string;
          owner_id: string;
          pack_size: number | null;
          quantity: number;
          strength: string | null;
          unit: string;
        };
        SetofOptions: {
          from: '*';
          to: 'stock_items';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      badge_count: { Args: Record<PropertyKey, never>; Returns: number };
      cancel_appointment: {
        Args: { appointment_id: string };
        Returns: {
          authorization_id: string | null;
          buffer_after_minutes: number;
          buffer_before_minutes: number;
          cancelled_at: string | null;
          created_at: string;
          ends_at: string;
          id: string;
          invite_sequence: number;
          invite_uid: string;
          location: string | null;
          notes: string | null;
          on_work_calendar: boolean;
          owner_id: string;
          provider: string | null;
          send_to_work_calendar: boolean;
          starts_at: string;
          title: string;
          visit_summary: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'appointments';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      claim_outbox: {
        Args: { max_rows?: number };
        Returns: {
          attempts: number;
          id: string;
          kind: Database['public']['Enums']['outbox_kind'];
          payload: Json;
          subscriptions: Json;
        }[];
      };
      create_stock_item: {
        Args: {
          effective_from?: string;
          interval_days?: number;
          kind: Database['public']['Enums']['stock_item_kind'];
          low_stock_threshold?: number;
          name: string;
          pack_size?: number;
          pattern?: Database['public']['Enums']['dose_schedule_pattern'];
          quantity?: number;
          strength?: string;
          times?: Json;
          unit: string;
          weekdays?: number[];
        };
        Returns: {
          archived_at: string | null;
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['stock_item_kind'];
          low_stock_threshold: number;
          name: string;
          owner_id: string;
          pack_size: number | null;
          quantity: number;
          strength: string | null;
          unit: string;
        };
        SetofOptions: {
          from: '*';
          to: 'stock_items';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      dismiss_delivery_problems: { Args: Record<PropertyKey, never>; Returns: undefined };
      due_doses: {
        Args: Record<PropertyKey, never>;
        Returns: {
          amount: number;
          dose_id: string;
          dose_schedule_id: string;
          due_at: string;
          name: string;
          stock_item_id: string;
          strength: string;
          unit: string;
          window_ends_at: string;
        }[];
      };
      duplicate_appointment: {
        Args: { appointment_id: string; ends_at: string; starts_at: string };
        Returns: {
          authorization_id: string | null;
          buffer_after_minutes: number;
          buffer_before_minutes: number;
          cancelled_at: string | null;
          created_at: string;
          ends_at: string;
          id: string;
          invite_sequence: number;
          invite_uid: string;
          location: string | null;
          notes: string | null;
          on_work_calendar: boolean;
          owner_id: string;
          provider: string | null;
          send_to_work_calendar: boolean;
          starts_at: string;
          title: string;
          visit_summary: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'appointments';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      export_all_data: { Args: Record<PropertyKey, never>; Returns: Json };
      heartbeat_age_seconds: { Args: Record<PropertyKey, never>; Returns: number };
      last_backup_at: { Args: Record<PropertyKey, never>; Returns: string };
      log_as_needed_dose: {
        Args: { amount: number; stock_item_id: string };
        Returns: {
          amount: number;
          answered_at: string | null;
          dose_schedule_id: string | null;
          due_at: string | null;
          id: string;
          next_reminder_at: string | null;
          owner_id: string;
          reminded_at: string | null;
          status: Database['public']['Enums']['dose_status'];
          status_changed_at: string;
          stock_item_id: string;
          taken_at: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'doses';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      month_dose_schedules: {
        Args: { month: string };
        Returns: {
          effective_from: string;
          effective_to: string;
          id: string;
          pattern: Database['public']['Enums']['dose_schedule_pattern'];
          stock_item_id: string;
          times: string[];
        }[];
      };
      month_doses: {
        Args: { month: string };
        Returns: {
          amount: number;
          dose_schedule_id: string;
          due_at: string;
          id: string;
          local_date: string;
          local_time: string;
          status: Database['public']['Enums']['dose_status'];
          stock_item_id: string;
          taken_at: string;
        }[];
      };
      record_backup: { Args: Record<PropertyKey, never>; Returns: undefined };
      record_outbox_result: {
        Args: {
          delivered_subscription_ids?: string[];
          error?: string;
          gone_subscription_ids?: string[];
          outbox_id: string;
        };
        Returns: undefined;
      };
      record_restock: {
        Args: {
          authorization_id?: string;
          note?: string;
          packs?: number;
          quantity?: number;
          restocked_on?: string;
          stock_item_id: string;
        };
        Returns: {
          authorization_id: string | null;
          created_at: string;
          id: string;
          note: string | null;
          owner_id: string;
          quantity: number;
          restocked_on: string;
          stock_item_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'restocks';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      record_stock_count: {
        Args: { counted_quantity: number; stock_item_id: string };
        Returns: {
          counted_at: string;
          counted_quantity: number;
          id: string;
          owner_id: string;
          previous_quantity: number;
          stock_item_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'stock_counts';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      remove_all_push_subscriptions: { Args: Record<PropertyKey, never>; Returns: undefined };
      remove_push_subscription: { Args: { endpoint: string }; Returns: undefined };
      renewal_chains: {
        Args: Record<PropertyKey, never>;
        Returns: {
          archived_at: string;
          covers: string;
          current_id: string;
          depth: number;
          expires_on: string;
          id: string;
          issued_on: string;
          reference_number: string;
          renewed: boolean;
          restocks: Json;
          stock_item_id: string;
          type: Database['public']['Enums']['authorization_type'];
        }[];
      };
      renewed: {
        Args: { '': Database['public']['Tables']['authorizations']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.renewed with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
      };
      save_dose_schedule: {
        Args: {
          effective_from?: string;
          interval_days?: number;
          pattern: Database['public']['Enums']['dose_schedule_pattern'];
          stock_item_id: string;
          times?: Json;
          weekdays?: number[];
        };
        Returns: {
          created_at: string;
          effective_from: string;
          effective_to: string | null;
          id: string;
          interval_days: number | null;
          owner_id: string;
          pattern: Database['public']['Enums']['dose_schedule_pattern'];
          stock_item_id: string;
          weekdays: number[] | null;
        };
        SetofOptions: {
          from: '*';
          to: 'dose_schedules';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      save_push_subscription: {
        Args: {
          app_origin: string;
          auth: string;
          endpoint: string;
          label?: string;
          p256dh: string;
        };
        Returns: string;
      };
      send_test_notification: { Args: Record<PropertyKey, never>; Returns: string };
      set_dose_status: {
        Args: { dose_id: string; status: Database['public']['Enums']['dose_status'] };
        Returns: {
          amount: number;
          answered_at: string | null;
          dose_schedule_id: string | null;
          due_at: string | null;
          id: string;
          next_reminder_at: string | null;
          owner_id: string;
          reminded_at: string | null;
          status: Database['public']['Enums']['dose_status'];
          status_changed_at: string;
          stock_item_id: string;
          taken_at: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'doses';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      snooze_dose: {
        Args: { dose_id: string };
        Returns: {
          amount: number;
          answered_at: string | null;
          dose_schedule_id: string | null;
          due_at: string | null;
          id: string;
          next_reminder_at: string | null;
          owner_id: string;
          reminded_at: string | null;
          status: Database['public']['Enums']['dose_status'];
          status_changed_at: string;
          stock_item_id: string;
          taken_at: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'doses';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      status: {
        Args: {
          appointment: Omit<
            Database['public']['Tables']['appointments']['Row'],
            Database['public']['Tables']['appointments']['ComputedFields']
          >;
        };
        Returns: Database['public']['Enums']['appointment_status'];
      };
      take_doses: {
        Args: { dose_ids: string[] };
        Returns: {
          amount: number;
          answered_at: string | null;
          dose_schedule_id: string | null;
          due_at: string | null;
          id: string;
          next_reminder_at: string | null;
          owner_id: string;
          reminded_at: string | null;
          status: Database['public']['Enums']['dose_status'];
          status_changed_at: string;
          stock_item_id: string;
          taken_at: string | null;
        }[];
        SetofOptions: {
          from: '*';
          to: 'doses';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      update_stock_item: {
        Args: {
          low_stock_threshold?: number;
          name: string;
          pack_size?: number;
          stock_item_id: string;
          strength?: string;
          unit: string;
        };
        Returns: {
          archived_at: string | null;
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['stock_item_kind'];
          low_stock_threshold: number;
          name: string;
          owner_id: string;
          pack_size: number | null;
          quantity: number;
          strength: string | null;
          unit: string;
        };
        SetofOptions: {
          from: '*';
          to: 'stock_items';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
    };
    Enums: {
      appointment_status: 'scheduled' | 'done' | 'cancelled';
      authorization_type: 'prescription' | 'form_17' | 'commitment';
      dose_schedule_pattern: 'daily' | 'weekdays' | 'every_n_days' | 'as_needed';
      dose_status: 'pending' | 'taken' | 'skipped' | 'missed';
      outbox_kind: 'push' | 'invite';
      outbox_status: 'pending' | 'sending' | 'sent' | 'failed';
      stock_item_kind: 'medication' | 'supply';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      appointment_status: ['scheduled', 'done', 'cancelled'],
      authorization_type: ['prescription', 'form_17', 'commitment'],
      dose_schedule_pattern: ['daily', 'weekdays', 'every_n_days', 'as_needed'],
      dose_status: ['pending', 'taken', 'skipped', 'missed'],
      outbox_kind: ['push', 'invite'],
      outbox_status: ['pending', 'sending', 'sent', 'failed'],
      stock_item_kind: ['medication', 'supply'],
    },
  },
} as const;
