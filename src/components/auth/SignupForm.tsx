"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUserStore } from "@/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, EyeOff, UserRound, Stethoscope, ShieldCheck } from "lucide-react";
import { showToast } from "@/lib/toast";
import type { UserDetail } from "@/types/common";
import type { SignupFormData } from "@/types/auth";

const IS_DEV = process.env.NODE_ENV !== "production";

export function SignupForm() {
    const router = useRouter();
    const setUser = useUserStore((state) => state.setUser);
    const [loading, setLoading] = useState(false);

    const [formData, setFormData] = useState<SignupFormData>({
        name: IS_DEV ? "Patient User" : "",
        email: IS_DEV ? "patient@gmail.com" : "",
        phoneNo: IS_DEV ? "9876543210" : "",
        age: IS_DEV ? "25" : "",
        address: IS_DEV ? "Connaught Place" : "",
        city: IS_DEV ? "New Delhi" : "",
        state: IS_DEV ? "Delhi" : "",
        pinCode: IS_DEV ? "110001" : "",
        gender: "MALE",
        password: IS_DEV ? "karan166" : "",
        confirmPassword: IS_DEV ? "karan166" : "",
        role: "PATIENT",
    });

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const handleChange = (field: keyof SignupFormData, value: string) => {
        if (field === "role") {
            if (IS_DEV) {
                const roleEmail = value === "PATIENT" ? "patient@gmail.com" : value === "DOCTOR" ? "doctor@gmail.com" : "admin@gmail.com";
                setFormData((prev) => ({
                    ...prev,
                    role: value as any,
                    email: (prev.email === "patient@gmail.com" || prev.email === "doctor@gmail.com" || prev.email === "admin@gmail.com" || prev.email === "doc@gmail.com") ? roleEmail : prev.email,
                    password: prev.password || "karan166",
                    confirmPassword: prev.confirmPassword || "karan166",
                }));
            } else {
                setFormData((prev) => ({ ...prev, role: value as any }));
            }
            return;
        }
        setFormData((prev) => ({ ...prev, [field]: value }));
    };

    const handleSignup = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!formData.gender) {
            showToast.warning("Please select gender.");
            return;
        }
        if (!/^\d{6}$/.test(formData.pinCode)) {
            showToast.warning("Please enter a valid 6-digit pincode.");
            return;
        }
        if (formData.password !== formData.confirmPassword) {
            showToast.error("Passwords do not match.");
            return;
        }
        if (formData.password.length < 6) {
            showToast.warning("Password must be at least 6 characters long.");
            return;
        }

        setLoading(true);

        try {
            const ageNum = Number(formData.age) || 0;
            const pinNum = Number(formData.pinCode) || 0;

            const response = await fetch("/api/user/signup", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                credentials: "include",
                body: JSON.stringify({
                    ...formData,
                    age: ageNum,
                    pinCode: pinNum,
                }),
            });

            const data = await response.json();
            // console.log("Signup Data:", data);
            // ...
            // console.log("Setting user in store:", userDetails);

            if (!response.ok) {
                showToast.error(data?.error || "Signup failed");
                setLoading(false);
                return;
            }

            if (!data?.user) {
                showToast.error("Signup did not return user data.");
                setLoading(false);
                return;
            }

            const userDetails: UserDetail = {
                id: data.user.id,
                email: data.user.email,
                phoneNo: data.user.phoneNo ?? "",
                name: data.user.name,
                age: data.user.age,
                gender: data.user.gender,
                role: data.user.role,
                address: data.user.address ?? "",
                city: data.user.city ?? "",
                state: data.user.state ?? "",
                pinCode: data.user.pinCode ?? 0,
                profileImageUrl: data.user.profileImageUrl ?? "",
                emailVerified: data.user.emailVerified ?? false,
                patientId: data.user.patientId ?? null,
                doctorId: data.user.doctorId ?? null,
                adminId: data.user.adminId ?? null,
            };

            console.log("Setting user in store:", userDetails);
            setUser(
                userDetails,
                data.user.patientId ?? null,
                data.user.doctorId ?? null
            );

            if (formData.role === "PATIENT") {
                router.push(`/patient/profile`);
            } else if (formData.role === 'DOCTOR') {
                router.push(`/doctor/profile`);
            } else {
                router.push(`/admin/profile`)
            }
        } catch (err: unknown) {
            const errorMessage = err instanceof Error ? err.message : "An unexpected error occurred";
            console.error("Signup Error:", errorMessage);
            showToast.error(errorMessage);
        } finally {
            setLoading(false);
        }
    };

    const roles = [
        { value: "PATIENT", label: "Patient", hint: "Book visits and keep records", icon: UserRound },
        { value: "DOCTOR", label: "Doctor", hint: "Set hours and see patients", icon: Stethoscope },
        { value: "ADMIN", label: "Admin", hint: "Run the clinic workspace", icon: ShieldCheck },
    ] as const;

    const sectionTitle = "font-sans text-sm font-semibold tracking-normal text-foreground";
    const eyeButton =
        "absolute right-0 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground";

    return (
        <div>
            <h1 className="text-3xl text-foreground">Create your account</h1>
            <p className="mt-2 text-muted-foreground">
                It takes about two minutes. We use your city and pincode to show doctors near you.
            </p>

            <form onSubmit={handleSignup} className="mt-8 flex flex-col gap-8" aria-label="signup form">
                <fieldset>
                    <legend className={sectionTitle}>I am signing up as</legend>
                    <div className="mt-3 grid gap-2 sm:grid-cols-3">
                        {roles.map(({ value, label, hint, icon: Icon }) => {
                            const checked = formData.role === value;
                            return (
                                <label
                                    key={value}
                                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-[border-color,background-color] duration-150 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/30 ${
                                        checked ? "border-primary bg-accent" : "border-input bg-card hover:bg-muted"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="role"
                                        value={value}
                                        checked={checked}
                                        onChange={(e) => handleChange("role", e.target.value as any)}
                                        required={value === "PATIENT"}
                                        className="sr-only"
                                    />
                                    <Icon className={`mt-0.5 size-5 shrink-0 ${checked ? "text-primary" : "text-muted-foreground"}`} aria-hidden="true" />
                                    <span>
                                        <span className="block text-sm font-medium text-foreground">{label}</span>
                                        <span className="block text-xs text-muted-foreground">{hint}</span>
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                </fieldset>

                <fieldset className="grid gap-4 sm:grid-cols-2">
                    <legend className={`${sectionTitle} mb-3`}>About you</legend>
                    <div className="flex flex-col gap-2 sm:col-span-2">
                        <Label htmlFor="name">Full Name</Label>
                        <Input
                            id="name"
                            type="text"
                            autoComplete="name"
                            placeholder="As it should appear on prescriptions"
                            value={formData.name}
                            onChange={(e) => handleChange("name", e.target.value)}
                            required
                        />
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="age">Age</Label>
                        <Input
                            id="age"
                            type="number"
                            inputMode="numeric"
                            placeholder="In years"
                            value={formData.age}
                            onChange={(e) => handleChange("age", e.target.value)}
                            required
                            min={0}
                        />
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="gender">Gender</Label>
                        <Select value={formData.gender} onValueChange={(value) => handleChange("gender", value as any)} required>
                            <SelectTrigger id="gender" className="w-full">
                                <SelectValue placeholder="Select gender" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="MALE">Male</SelectItem>
                                <SelectItem value="FEMALE">Female</SelectItem>
                                <SelectItem value="BINARY">Binary</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </fieldset>

                <fieldset className="grid gap-4 sm:grid-cols-2">
                    <legend className={`${sectionTitle} mb-3`}>How we reach you</legend>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="email">Email</Label>
                        <Input
                            id="email"
                            type="email"
                            autoComplete="email"
                            placeholder="you@example.com"
                            value={formData.email}
                            onChange={(e) => handleChange("email", e.target.value)}
                            required
                        />
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="phone">Mobile Number</Label>
                        <Input
                            id="phone"
                            type="tel"
                            autoComplete="tel"
                            placeholder="10-digit mobile number"
                            value={formData.phoneNo}
                            onChange={(e) => handleChange("phoneNo", e.target.value)}
                            required
                        />
                    </div>
                </fieldset>

                <fieldset className="grid gap-4 sm:grid-cols-6">
                    <legend className={`${sectionTitle} mb-3`}>Address</legend>
                    <div className="flex flex-col gap-2 sm:col-span-6">
                        <Label htmlFor="address">Full Address</Label>
                        <Input
                            id="address"
                            type="text"
                            autoComplete="street-address"
                            placeholder="House, street and area"
                            value={formData.address}
                            onChange={(e) => handleChange("address", e.target.value)}
                            required
                        />
                    </div>
                    <div className="flex flex-col gap-2 sm:col-span-2">
                        <Label htmlFor="city">City</Label>
                        <Input
                            id="city"
                            type="text"
                            autoComplete="address-level2"
                            value={formData.city}
                            onChange={(e) => handleChange("city", e.target.value)}
                            required
                        />
                    </div>
                    <div className="flex flex-col gap-2 sm:col-span-2">
                        <Label htmlFor="state">State</Label>
                        <Input
                            id="state"
                            type="text"
                            autoComplete="address-level1"
                            value={formData.state}
                            onChange={(e) => handleChange("state", e.target.value)}
                            required
                        />
                    </div>
                    <div className="flex flex-col gap-2 sm:col-span-2">
                        <Label htmlFor="pinCode">Pincode</Label>
                        <Input
                            id="pinCode"
                            type="text"
                            inputMode="numeric"
                            autoComplete="postal-code"
                            placeholder="6 digits"
                            value={formData.pinCode}
                            onChange={(e) => handleChange("pinCode", e.target.value)}
                            required
                        />
                    </div>
                </fieldset>

                <fieldset className="grid gap-4 sm:grid-cols-2">
                    <legend className={`${sectionTitle} mb-3`}>Password</legend>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="password">Password</Label>
                        <div className="relative">
                            <Input
                                id="password"
                                type={showPassword ? "text" : "password"}
                                autoComplete="new-password"
                                value={formData.password}
                                onChange={(e) => handleChange("password", e.target.value)}
                                required
                                className="pr-11"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className={eyeButton}
                                aria-label={showPassword ? "Hide password" : "Show password"}
                            >
                                {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                            </button>
                        </div>
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="confirmPassword">Confirm Password</Label>
                        <div className="relative">
                            <Input
                                id="confirmPassword"
                                type={showConfirmPassword ? "text" : "password"}
                                autoComplete="new-password"
                                value={formData.confirmPassword}
                                onChange={(e) => handleChange("confirmPassword", e.target.value)}
                                required
                                className="pr-11"
                            />
                            <button
                                type="button"
                                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                className={eyeButton}
                                aria-label={showConfirmPassword ? "Hide confirmed password" : "Show confirmed password"}
                            >
                                {showConfirmPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                            </button>
                        </div>
                    </div>
                </fieldset>

                <div className="flex flex-col-reverse gap-4 border-t pt-6 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-muted-foreground">
                        Already have an account?{" "}
                        <Link href="/auth/login" className="font-medium text-primary underline underline-offset-4 hover:no-underline">
                            Login
                        </Link>
                    </p>
                    <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={loading}>
                        {loading ? "Creating your account..." : "Create Account"}
                    </Button>
                </div>
            </form>
        </div>
    );
}
