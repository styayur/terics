const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const PERIODS = ["1-2", "3-4", "5-6", "7-8", "9-10"];
const TEACHERS = ["张伟", "李华", "王芳", "刘强", "陈明"];

export function stressCsv(courseCount = 240, weeks = "1-16") {
  const lines = ["课程,教师,地点,星期,节次,周次,备注"];
  for (let index = 0; index < courseCount; index += 1) {
    const name = `压力课程${String(index + 1).padStart(3, "0")}`;
    lines.push(
      [
        name,
        TEACHERS[index % TEACHERS.length],
        `教学楼${(index % 20) + 1}-${String((index % 40) + 1).padStart(3, "0")}`,
        WEEKDAYS[index % WEEKDAYS.length],
        PERIODS[index % PERIODS.length],
        weeks,
        index % 7 === 0 ? "压力测试" : "",
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
