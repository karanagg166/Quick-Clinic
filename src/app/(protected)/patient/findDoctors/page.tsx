"use client";

import { useEffect, useState } from "react";
import DoctorCard from "@/components/doctor/doctorCard";
import type { Doctor } from "@/types/doctor";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import PageHeader from "@/components/general/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { showToast } from "@/lib/toast";




import { ChevronDown, Navigation, Search } from "lucide-react";

export default function FindDoctorsPage() {
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [name, setName] = useState("");
  const [minFees, setMinFees] = useState("");
  const [maxFees, setMaxFees] = useState("");
  const [minExperience, setMinExperience] = useState("");
  const [maxExperience, setMaxExperience] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [gender, setGender] = useState("");
  const [age, setAge] = useState("");
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [specializations, setSpecializations] = useState<string[]>([]);
  const [distanceUnavailable, setDistanceUnavailable] = useState(false);
  const [requestingLocation, setRequestingLocation] = useState(false);

  // Fetch specializations on mount
  useEffect(() => {
    let mounted = true;

    const fetchSpecializations = async () => {
      try {
        const res = await fetch("/api/doctors/specializations");
        if (!res.ok) {
          console.error("Failed to fetch specializations:", res.status);
          return;
        }
        const data = await res.json();
        if (mounted) {
          // adjust to the shape your API returns; fallback to empty array
          setSpecializations(data.specialties ?? data.specializations ?? []);
        }
      } catch (error) {
        console.error("Error fetching specializations:", error);
      }
    };

    fetchSpecializations();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSearch = async (overrideFilters?: {
    city?: string;
    state?: string;
    specialty?: string;
    gender?: string;
    name?: string;
    minFees?: string;
    maxFees?: string;
    minExperience?: string;
    maxExperience?: string;
    age?: string;
  }, coordinates?: { latitude: number; longitude: number }) => {
    setLoading(true);
    setSearched(true);

    try {
      const params = new URLSearchParams();
      const actualCity = overrideFilters ? (overrideFilters.city ?? "") : city;
      const actualState = overrideFilters ? (overrideFilters.state ?? "") : state;
      const actualSpecialty = overrideFilters ? (overrideFilters.specialty ?? "") : specialty;
      const actualGender = overrideFilters ? (overrideFilters.gender ?? "") : gender;
      const actualName = overrideFilters ? (overrideFilters.name ?? "") : name;
      const actualMinFees = overrideFilters ? (overrideFilters.minFees ?? "") : minFees;
      const actualMaxFees = overrideFilters ? (overrideFilters.maxFees ?? "") : maxFees;
      const actualMinExperience = overrideFilters ? (overrideFilters.minExperience ?? "") : minExperience;
      const actualMaxExperience = overrideFilters ? (overrideFilters.maxExperience ?? "") : maxExperience;
      const actualAge = overrideFilters ? (overrideFilters.age ?? "") : age;

      if (actualCity) params.append("city", actualCity);
      if (actualState) params.append("state", actualState);
      if (actualSpecialty && actualSpecialty !== "all") params.append("specialization", actualSpecialty);
      if (actualGender && actualGender !== "all") params.append("gender", actualGender);
      if (actualName) params.append("name", actualName);
      if (actualMinFees) params.append("minFees", actualMinFees);
      if (actualMaxFees) params.append("maxFees", actualMaxFees);
      if (actualMinExperience) params.append("minExperience", actualMinExperience);
      if (actualMaxExperience) params.append("maxExperience", actualMaxExperience);
      if (actualAge) params.append("age", actualAge);
      if (coordinates) {
        params.append("lat", String(coordinates.latitude));
        params.append("lng", String(coordinates.longitude));
      }
      const res = await fetch(`/api/doctors?${params.toString()}`, {
        method: "GET",
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        const doctorsData = Array.isArray(data) ? data : data.doctors ?? [];

        setDoctors(doctorsData);
        setDistanceUnavailable(Boolean(!Array.isArray(data) && data.distanceUnavailable));
      } else {
        console.error("Failed to fetch doctors:", res);
        setDoctors([]);
        setDistanceUnavailable(Boolean(coordinates));
      }
    } catch (error) {
      console.error("Error fetching doctors:", error);
      setDoctors([]);
      setDistanceUnavailable(Boolean(coordinates));
    } finally {
      setLoading(false);
    }
  };

  const handleNearbySearch = () => {
    if (!navigator.geolocation) {
      showToast.error("Geolocation is not supported by your browser.");
      setDistanceUnavailable(true);
      void handleSearch().then(() => setDistanceUnavailable(true));
      return;
    }

    setRequestingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setRequestingLocation(false);
        showToast.success("Location acquired. Finding doctors near you...");
        void handleSearch(undefined, {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (geoError) => {
        setRequestingLocation(false);
        setDistanceUnavailable(true);
        let msg = "Could not get your location. Please check browser permissions or search by city/state.";
        if (geoError.code === geoError.PERMISSION_DENIED) {
          msg = "Location access was denied. Please allow location permissions in your browser or search by city.";
        } else if (geoError.code === geoError.TIMEOUT) {
          msg = "Location request timed out. Please try again or search by city.";
        }
        showToast.error(msg);
        void handleSearch().then(() => setDistanceUnavailable(true));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  // Load doctors on mount
  useEffect(() => {
    handleSearch();
  }, []);

  const handleClear = () => {
    setCity("");
    setState("");
    setName("");
    setMinFees("");
    setMaxFees("");
    setMinExperience("");
    setMaxExperience("");
    setSpecialty("");
    setGender("");
    setAge("");
    setDistanceUnavailable(false);
    handleSearch({
      city: "",
      state: "",
      specialty: "",
      gender: "",
      name: "",
      minFees: "",
      maxFees: "",
      minExperience: "",
      maxExperience: "",
      age: "",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Find a doctor"
        description="Search by name, specialty or city, or let us sort doctors by how far they are from you."
        actions={
          <Button onClick={handleNearbySearch} variant="outline" disabled={loading || requestingLocation}>
            <Navigation aria-hidden="true" />
            {requestingLocation ? "Getting your location..." : "Find doctors near me"}
          </Button>
        }
      />

      <Card>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              handleSearch();
            }}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="doctor-name">Doctor Name</Label>
              <Input
                id="doctor-name"
                type="text"
                placeholder="For example, Mehta"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="specialty">Specialty</Label>
              <Select value={specialty} onValueChange={setSpecialty}>
                <SelectTrigger id="specialty" className="w-full">
                  <SelectValue placeholder="All Specializations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Specializations</SelectItem>
                  {specializations.map((spec) => (
                    <SelectItem key={spec} value={spec}>
                      {spec.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="city">City</Label>
              <Input
                id="city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="state">State</Label>
              <Input
                id="state"
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
              />
            </div>
            </div>

            <details className="group rounded-lg border bg-muted/50 open:bg-transparent" open={Boolean(gender !== "all" || minFees || maxFees || minExperience || maxExperience || age)}>
              <summary className="flex h-11 cursor-pointer list-none items-center justify-between rounded-lg px-4 text-sm font-medium text-foreground marker:hidden">
                More filters: fee, experience, gender, age
                <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="grid grid-cols-1 gap-4 border-t p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="gender">Gender</Label>
              <Select value={gender} onValueChange={setGender}>
                <SelectTrigger id="gender" className="w-full">
                  <SelectValue placeholder="All Genders" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Genders</SelectItem>
                  <SelectItem value="MALE">Male</SelectItem>
                  <SelectItem value="FEMALE">Female</SelectItem>
                  <SelectItem value="BINARY">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="min-fees">Min Fees (₹)</Label>
              <Input
                id="min-fees"
                type="number"
                value={minFees}
                onChange={(e) => setMinFees(e.target.value)}
                inputMode="numeric"
                min={0}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="max-fees">Max Fees (₹)</Label>
              <Input
                id="max-fees"
                type="number"
                value={maxFees}
                onChange={(e) => setMaxFees(e.target.value)}
                inputMode="numeric"
                min={0}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="age">Doctor's age</Label>
              <Input
                id="age"
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                inputMode="numeric"
                min={0}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="min-exp">Min Experience (years)</Label>
              <Input
                id="min-exp"
                type="number"
                value={minExperience}
                onChange={(e) => setMinExperience(e.target.value)}
                inputMode="numeric"
                min={0}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="max-exp">Max Experience (years)</Label>
              <Input
                id="max-exp"
                type="number"
                value={maxExperience}
                onChange={(e) => setMaxExperience(e.target.value)}
                inputMode="numeric"
                min={0}
              />
            </div>
              </div>
            </details>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={loading}>
                <Search aria-hidden="true" />
                {loading ? "Searching..." : "Search"}
              </Button>
              <Button type="button" onClick={handleClear} variant="ghost" disabled={loading}>
                Clear
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section aria-labelledby="results-heading" aria-busy={loading}>
        {distanceUnavailable && (
          <p role="status" className="mb-4 rounded-lg border border-warning-line bg-warning-soft p-3 text-sm text-warning">
            Distance and travel time are unavailable right now. Showing doctors that match your filters instead.
          </p>
        )}

        {loading && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        )}

        {!loading && searched && doctors.length === 0 && (
          <div className="rounded-xl border border-dashed p-8 text-center">
            <p className="font-medium text-foreground">No doctors match these filters.</p>
            <p className="mt-1 text-sm text-muted-foreground">Try removing the fee or experience limits, or search a nearby city.</p>
            <Button type="button" variant="outline" size="sm" className="mt-4" onClick={handleClear}>
              Clear filters
            </Button>
          </div>
        )}

        {!loading && doctors.length > 0 && (
          <>
            <h2 id="results-heading" className="mb-4 flex items-baseline gap-2 text-xl text-foreground">
              Search Results
              <span className="font-sans text-sm font-normal tabular-nums text-muted-foreground">
                {doctors.length} {doctors.length === 1 ? "doctor" : "doctors"}
              </span>
            </h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {doctors.map((doctor) => (
                <DoctorCard key={doctor.id} doctor={doctor} />
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
