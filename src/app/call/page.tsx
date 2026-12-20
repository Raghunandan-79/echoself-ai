import {redirect} from "next/navigation";

export default function CallPage(){
  redirect("/mentor?role=project");
}
