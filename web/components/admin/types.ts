export interface AdminFeedback {
  onSuccess: (message: string) => void;
  onError: (error: unknown) => void;
}
