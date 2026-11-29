import { SignupForm } from "@/components/auth/SignupForm";

export default function Signup() {
  return (
    <div className="flex justify-center px-4 py-12 sm:py-16">
      <div className="w-full max-w-2xl">
        <SignupForm />
      </div>
    </div>
  );
}
